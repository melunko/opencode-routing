import { execFile } from "node:child_process"
import fs from "node:fs/promises"
import os from "node:os"
import path from "node:path"

/** OpenCode runs on Bun, which brings the parsers. Without it, as in the tests, those files count as fine. */
interface BunParsers {
  Transpiler: new (options: { loader: "jsx" | "ts" | "tsx"; macro: false }) => { transformSync: (code: string) => string }
  TOML: { parse: (text: string) => unknown }
  YAML: { parse: (text: string) => unknown }
  which: (command: string) => string | null
}
const bun = () => (globalThis as { Bun?: BunParsers }).Bun

const code = /\.([cm]?[jt]sx?|py|rb|go|rs|java|kts?|swift|c|cc|cpp|h|hpp|cs|php|luau?|sh|ps1|sql|vue|svelte|dart|exs?|scala|zig|gd)$/i
/** Files that can be wrong in a way only running something shows. A changed text or style needs no test. */
export const isCode = (file: string) => code.test(file)
const look = /\.(css|s[ac]ss|less|html?|[jt]sx|vue|svelte|astro|xaml|qss|qml)$/i
/** Files that decide how something looks, which only a picture shows. */
export const isLook = (file: string) => look.test(file)

/** Words in front of the command that counts. */
const before = /^((sudo|doas|time|nohup|exec|command|env|if|then|else|elif|do|while|until|try|finally|!|xargs(\s+-\S+)*)\s+|\w+=\S*\s+)+/i
const looking = /^(if|then|else|elseif|elif|fi|do|done|while|until|for|foreach|try|catch|finally|switch|function|return|exit|true|false|cd|pushd|popd|ls|dir|tree|pwd|echo|printf|cat|type|head|tail|less|more|nl|wc|sort|awk|find(?!.*-exec\w*\s+\S*(python|node|sh)\b)|fd|grep|rg|findstr|which|where|stat|file|diff|du|df|ps|env|whoami|date|sleep|mkdir|touch|cp|mv|ln|chmod|chown|tar|unzip|xcopy|robocopy|export|set|unset|git|gh|%|\?|get-\w+|set-location|select-\w+|\w+-object|(test|resolve|join|split)-path|write-\w+|format-\w+|out-\w+|convert\w+-\w+)(\.exe)?(\s|$)/i
/** Prepares, tidies or cleans up. None of it says whether the code works. */
const preparing = new RegExp(String.raw`^(rm|del|erase|rmdir|rd|ren|md|ni|ri|mi|rni|cpi|sed|kill|pkill|taskkill|start-sleep|stop-process|(set|add|clear)-content|(new|copy|move|rename|remove|set)-item`
  + String.raw`|(\S+ -m )?pip3? \w*install|\S+ --version|\S*python[\d.]* -V|(node|npm|pnpm|yarn|bun|deno) -v|(yarn|pnpm)$|((source|\.)\s+)?\S*[\\/]activate(\.\w+)?`
  + String.raw`|(npm|pnpm|yarn|bun|pipx|uv|poetry|pdm|pipenv|conda|cargo|rustup|go|dotnet|composer|bundle|gem|flutter|dart|apt|apt-get|dnf|yum|pacman|apk|brew|winget|choco|scoop|snap|nvm)(\.cmd|\.exe)? (install|uninstall|i|ci|add|remove|update|upgrade|sync|lock|restore|get|mod|pub|pip|-S\w*)`
  + String.raw`|(npx (-\S+ )*)?(prettier|black|isort|gofmt)\s.*|(ruff|cargo|go|dotnet) (format|fmt))(\s|$)`, "i")
const program = String.raw`(""|\S*?\b(python[\d.]*|py|node|bun|deno)(\.exe)?)`
/** Code typed into the command itself, as in python -c "…". */
const typed = new RegExp(String.raw`^${program}(\s+-(X \S+|\S+))*?\s+(-[a-z]*[cep]\s*""|-?\s*<<|-$)`, "i")
/** What starts a program, unlike a variable, a quoted text or .Length after a bracket. A text with something behind it is a path with spaces, unless an operator follows. */
const starts = /^([a-z_~/%?]|\.{1,2}[\\/]|\.\s|""\s+(?!-\w{2}|[-+.,=[]\s?[^a-z])\S)/i
/** The single commands of a line, with every quoted text and typed program cut down to "". */
const parts = (command: string) => command
  .replace(/@(['"])\r?\n[^]*?\n\1@/g, '""').replace(/<<-?\s*(['"]?)(\w+)\1.*\n[^]*?\n\2(?=\s|$)/g, "<<").replace(/"(\\"|[^"])*"|'[^']*'/g, '""').replace(/(^|\s)#[^\n]*/g, "$1")
  .split(/&&|\|\||[;|\n(){}]/).flatMap(part => {
    const text = part.trim().replace(/^\$[\w:.]+\s*\+?=\s*/, ""), called = /^&\s*\S/.test(text), line = text.replace(/^&\s*/, "").replace(before, "")
    return line && (called || starts.test(line)) ? [line] : []
  })
/** Whether a command can have shown that these changed files work. Looking around, installing and deleting cannot, nor can typed code that only reads files. */
export function proves(command: string, files: Iterable<string>): boolean {
  const text = command.slice(0, 20_000)
  // A package is loaded by the name of its folder.
  const names = [...files].flatMap(file => [path.parse(file).name, path.basename(path.dirname(file))]).filter(name => /\w/.test(name)).map(name => name.replace(/[^\w-]/g, "\\$&")).join("|")
  const loads = /subprocess|os\.system|child_process|\b(localhost|127\.0\.0\.1)\b/.test(text) || !!names && new RegExp(`\\b(import|from)\\s[^;()\\n]*\\b(${names})\\b|\\b(require|import|import_module|run_path|run_module|exec)\\([^;)\\n]*\\b(${names})\\b`).test(text)
  return parts(text).some(part => typed.test(part) ? loads : !looking.test(part) && !preparing.test(part))
}
/** Tools that are not OpenCode's own reach another program, such as a game editor. */
export const outside = (tool: string) => !/^(execute|shell|read|grep|glob|edit|write|patch|question|skill|subagent|handoff|todowrite|websearch|webfetch|fetch|(opencode|automation)_\w+)$/.test(tool)
/** They may have run the change, unless their name says that they only look. */
export const reaches = (tool: string) => outside(tool) && !/(^|[._])(get|list|search|read|find|fetch|inspect)(?![a-z])/i.test(tool)

/** A message as it goes to the model. */
export interface Sent { role: string; content: readonly { type: string; name?: string; input?: unknown }[] }
/** Adds words to a message without a new one, because models such as DeepSeek forget what they thought before each new message of the user. */
export function attach(messages: Sent[], index: number, text: string): void {
  const message = messages[index]!, part = message.content.at(-1) as { result?: { type: string; value: unknown } } | undefined, words = { type: "text", text }
  if (!part?.result) { messages[index] = { ...message, content: [...message.content, words] }; return }
  const { type, value } = part.result
  const result = type === "content" ? { type, value: [...value as object[], words] } : { type: type === "json" ? "text" : type, value: `${typeof value === "string" ? value : JSON.stringify(value)}\n\n${text}` }
  messages[index] = { ...message, content: [...message.content.slice(0, -1), { ...part, result } as never] }
}
/**
 * Tells a model that works with commands about servers it has never called. Twice in a row, because not every model listens
 * at once, and never again: they may have nothing to do with this work. The words stay where the model read them, worked out
 * from the messages alone, or some providers would read the whole conversation again at full price.
 */
export function remindOf(messages: Sent[], servers: readonly string[], text: string, working: boolean): void {
  let commands = 0, times = 0
  for (const [index, { role, content }] of [...messages].entries()) {
    if (role === "user") commands = 0
    if (role === "assistant") for (const { type, name, input } of content) if (type === "tool-call") {
      if (servers.some(server => name!.startsWith(`${server}_`) || name === "execute" && String((input as { code?: unknown } | null)?.code).includes(server))) return
      if (name === "shell") commands++
    }
    if (role === "assistant" || (index + 1 < messages.length ? messages[index + 1]!.role !== "assistant" : !working)) continue
    if (commands >= 3 && times++ < 2) attach(messages, index, text)
  }
}

/** The files a call is about to change, as the model wrote them. */
export function targets(tool: string, input: unknown): string[] {
  const { path: file, patchText } = (input && typeof input === "object" ? input : {}) as { path?: unknown; patchText?: unknown }
  if (tool === "patch") return typeof patchText === "string" ? [...patchText.matchAll(/^\*\*\* (?:Add File|Update File|Move to): (.+)$/gm)].map(match => match[1]!.trim()) : []
  return (tool === "edit" || tool === "write") && typeof file === "string" ? [file] : []
}

type ParseError = { message?: string; position?: { line?: number; column?: number } | null }
const first = (error: unknown, limit = 3) => {
  // Bun throws several errors together and a single one as it is.
  const { errors, ...single } = { ...(error as ParseError & { errors?: ParseError[] }), message: (error as ParseError).message, position: (error as ParseError).position }
  return (errors?.length ? errors : [single]).slice(0, limit).map(({ message, position }) => `${position?.line ? `${position.line}:${position.column} ` : ""}${message ?? "cannot be parsed"}`).join("\n")
}
const attempt = (run: () => unknown) => { try { run() } catch (error) { return first(error) } }

/** Python by its full path, but never one from the project, and not the Windows stub that opens the Store. */
function python(directory: string): string | undefined {
  const inside = (file: string) => !path.relative(directory, file).startsWith("..") && !path.isAbsolute(path.relative(directory, file))
  return ["python3", "python"].map(name => bun()?.which(name)).find((file): file is string => !!file && path.isAbsolute(file) && (process.platform !== "win32" || /\.exe$/i.test(file)) && !/[\\/]WindowsApps[\\/]/i.test(file) && !inside(file)) // a .bat, as pyenv has, cannot be started without a shell
}
const parsePython = (program: string, text: string) => new Promise<string | undefined>(resolve => {
  // -I and another folder: a file of the project must not run here.
  const child = execFile(program, ["-I", "-c", "import ast,sys\ntry: ast.parse(sys.stdin.buffer.read())\nexcept SyntaxError as e: print(f'{e.lineno}:{e.offset} {e.msg}')"], { cwd: os.tmpdir(), timeout: 5000, windowsHide: true }, (error, output) => resolve(error ? undefined : output.trim() || undefined))
  child.stdin?.on("error", () => {}).end(text)
})

/** The first syntax errors of a file, or undefined when it is fine, unknown, gone or too large to be worth it. */
export async function syntaxError(file: string, directory: string): Promise<string | undefined> {
  const kind = /\.(?:[cm]?([jt]s)|([jt]sx)|(json|toml|ya?ml|py))$/i.exec(file)
  const text = kind && await fs.readFile(file, "utf8").catch(() => undefined)
  if (!kind || !text || text.length > 1_000_000) return
  const type = (kind[1] ?? kind[2] ?? kind[3])!.toLowerCase(), parsers = bun()
  if (type === "json") return /(^|[\\/])([tj]sconfig[^\\/]*\.json$|\.vscode[\\/])/i.test(file) ? undefined : attempt(() => JSON.parse(text.replace(/^\uFEFF/, ""))) // those allow comments
  if (type === "py") { const program = python(directory); return program ? parsePython(program, text) : undefined }
  if (!parsers) return
  if (type === "toml") return attempt(() => parsers.TOML.parse(text))
  if (type.startsWith("y")) return text.includes("{{") ? undefined : attempt(() => parsers.YAML.parse(text)) // a template, not YAML yet
  // Bun runs macros while it parses, so without this a file of a stranger's project could start its own code.
  const found = attempt(() => new parsers.Transpiler({ loader: type === "ts" || type === "tsx" ? type : "jsx", macro: false }).transformSync(text))
  return found && /macros? (are|is) disabled/i.test(found) ? undefined : found
}

/** Commands of the project that check it, so the agent does not have to look for them. */
export async function projectChecks(directory: string): Promise<string[]> {
  const read = (name: string) => fs.readFile(path.join(directory, name), "utf8").catch(() => undefined)
  const [manifest, cargo, go, pyproject, bunLock, pnpm, yarn] = await Promise.all(["package.json", "Cargo.toml", "go.mod", "pyproject.toml", "bun.lock", "pnpm-lock.yaml", "yarn.lock"].map(read))
  const found: string[] = []
  try {
    const { scripts } = JSON.parse(manifest ?? "{}") as { scripts?: Record<string, string> }
    const run = bunLock ? "bun run" : pnpm ? "pnpm run" : yarn ? "yarn run" : "npm run"
    found.push(...["typecheck", "check", "lint", "test", "build"].filter(name => typeof scripts?.[name] === "string").map(name => `${run} ${name}`))
  } catch {} // a broken package.json is reported when it is edited
  if (cargo) found.push("cargo check", "cargo test")
  if (go) found.push("go vet ./...", "go test ./...")
  if (pyproject?.includes("pytest")) found.push("pytest")
  return found
}
