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

const looking = /^(cd|pushd|popd|ls|dir|tree|pwd|echo|printf|cat|type|head|tail|less|more|wc|sort|find|fd|grep|rg|findstr|which|where|stat|file|diff|date|sleep|mkdir|touch|cp|mv|git|gh|get-\w+|set-location|select-\w+|where-object|test-path|write-(host|output)|measure-object|format-\w+|out-string)(\.exe)?(\s|$)/i
/** Whether a command only looks around or moves files. Anything else may have run the change. */
export const onlyLooks = (command: string) => command.replace(/"[^"]*"|'[^']*'/g, '""').split(/&&|\|\||[;|\n]/).map(part => part.trim()).filter(Boolean).every(part => looking.test(part))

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
