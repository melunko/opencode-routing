import test from "node:test"
import assert from "node:assert/strict"
import fs from "node:fs"
import os from "node:os"
import path from "node:path"
import plugin from "../src/index.ts"
import { isCode, isLook, projectChecks, proves, reaches, remindOf, syntaxError, targets, type Sent } from "../src/checks.ts"
import { speakUtf8 } from "../src/coding.ts"
import { addRules, concrete, finishNote, isRawCall, rules, serverNote } from "../src/prompts.ts"
import { defaults, normalize, readTokens, type Coding } from "../src/settings.ts"
import { start } from "./host.ts"

const folder = (files: Record<string, string> = {}) => {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), "routing-"))
  for (const [name, text] of Object.entries(files)) fs.writeFileSync(path.join(directory, name), text)
  process.on("exit", () => fs.rmSync(directory, { recursive: true, force: true }))
  return directory
}
const picture = [{ type: "file", mime: "image/png", uri: "x" }]
const open = async (coding: Partial<Coding> = {}, files: Record<string, string> = {}, model = "sees") => {
  const directory = folder(files), host = await start(plugin, { coding }, { s: { model: { providerID: "a", id: model } } }, directory)
  let calls = 0
  /** Runs one tool call as OpenCode does, with the file change between the two hooks, and returns what the model reads. */
  const call = async (tool: string, input: object, { exit, change, text = "done", inside = false }: { exit?: number; change?: Record<string, string>; text?: string | object[]; inside?: boolean } = {}) => {
    const id = `call-${++calls}`
    await host.fire("tool.execute.before", { tool, input, id, sessionID: "s" })
    for (const [name, content] of Object.entries(change ?? {})) fs.writeFileSync(path.join(directory, name), content)
    const event = await host.fire("tool.execute.after", { tool, input, id, messageID: inside ? "script" : id, codemode: inside, sessionID: "s", status: "completed", result: { content: text, metadata: exit === undefined ? {} : { exit } } as { content: string | object[] } })
    return typeof event.result.content === "string" ? event.result.content : event.result.content.flatMap(part => "text" in part ? [part.text] : []).join("\n")
  }
  const write = (name: string, content: string) => call("write", { path: name, content }, { change: { [name]: content } })
  const shell = (command: string, exit = 0, text = "out") => call("shell", { command }, { exit, text })
  const idle = async (background: object[] = []) => { await host.fire("session.experimental.idle", { sessionID: "s", background }); return host.sent.length }
  return { host, call, write, shell, idle }
}

test("every part is on at first, can be switched off alone, and damaged values fall back", async () => {
  assert.deepEqual(normalize({ coding: { rules: "x", memory: false } }).coding, { ...defaults.coding, memory: 0 })
  for (const memory of [true, 10, 60_000.5, "x"]) assert.equal(normalize({ coding: { memory } }).coding.memory, defaults.coding.memory)
  assert.deepEqual(normalize({ coding: 5 }).coding, defaults.coding)
  const host = await start(plugin, {})
  assert.deepEqual(host.skills().filter(skill => skill.autoinvoke === false).map(skill => skill.id), ["chrome"], "a skill of the Claude app is not offered, one of the user is")
  const { settings } = await host.rpc.settings({ change: { coding: { lean: false } } }, { error: assert.fail })
  assert.deepEqual(settings.coding, { ...defaults.coding, lean: false }); assert.equal(settings.on, true)
  assert.ok(host.tools().includes("generate_image"), "applied without a restart"); assert.ok(host.skills().every(skill => skill.autoinvoke !== false))
})
test("routing and better coding are switched separately", async () => {
  const system = () => [{ type: "text", text: "You are an AI agent running in OpenCode.\n\n# Working in codebases\n- old" }]
  const read = async (host: Awaited<ReturnType<typeof start>>) => (await host.fire("session.context", { sessionID: "s", agent: "build", tools: {}, system: system() })).system[0]!.text
  const scout = { models: { scout: { providerID: "a", id: "b" } } }
  const noRouting = await start(plugin, { ...scout, on: false })
  assert.equal(noRouting.agent("scout"), undefined); assert.ok((await read(noRouting)).includes(rules))
  const noCoding = await start(plugin, { ...scout, coding: { on: false } })
  assert.ok(noCoding.agent("scout")); assert.equal(await read(noCoding), system()[0]!.text); assert.equal(noCoding.tools().length, 3); assert.equal(noCoding.limit("huge").context, 1_000_000)
})
test("the rules replace OpenCode's section, keep the rest, and stay short", () => {
  const apply = (text: string) => { const system = [{ text: "x" }, { text }]; addRules(system); return system[1]!.text }
  assert.equal(apply("You are an AI agent running in OpenCode.\n\n# Working in codebases\n- old\n- older\n\n# Autonomy\n- keep"), `You are an AI agent running in OpenCode.\n\n${rules}\n\n# Autonomy\n- keep`)
  assert.equal(apply("# AGENTS\n\n## Working in codebases\n- of the project"), "# AGENTS\n\n## Working in codebases\n- of the project")
  assert.equal(apply("You are an AI agent running in OpenCode, renamed sections"), `You are an AI agent running in OpenCode, renamed sections\n\n${rules}`)
  assert.equal(apply("You are the scout"), "You are the scout")
  assert.equal(apply("You are an AI agent running in OpenCode.\n- Prefer dedicated tools over shell commands; fall back to the shell when a tool cannot do what you need.\n- Next\n\n# Working in codebases\n- old"), `You are an AI agent running in OpenCode.\n${concrete}\n- Next\n\n${rules}`)
  assert.ok(rules.length < 700, String(rules.length)) // about 130 tokens
})
test("only windows above the limit shrink, and image tools are hidden", async () => {
  const host = await start(plugin, {})
  assert.deepEqual(host.limit("huge"), { context: 200_000, input: 200_000, output: 64_000 }); assert.equal(host.limit("small").context, 128_000)
  assert.deepEqual(host.tools(), ["read"])
})
test("the chosen number is where OpenCode summarises, and changes without a restart", async () => {
  /** OpenCode 2.6.7 without `compaction.buffer`. */
  const summarises = ({ context, input }: { context: number; input?: number }) => { const size = Math.min(input ?? context, context); return size - Math.max(Math.floor(size * 0.15), size >= 32_000 ? 16_000 : 0) }
  const host = await start(plugin, {})
  for (const memory of [50_000, 60_000, 90_000, 100_000, 123_000, 170_000, 400_000]) {
    await host.rpc.settings({ change: { coding: { memory } } }, { error: assert.fail })
    assert.ok(Math.abs(summarises(host.limit("huge")) - memory) <= 1, `${memory}: ${summarises(host.limit("huge"))}`)
  }
  await host.rpc.settings({ change: { coding: { memory: 0 } } }, { error: assert.fail })
  assert.equal(host.limit("huge").context, 1_000_000)
  assert.deepEqual(["120", "120k", "120 000", "120 tys."].map(readTokens), Array(4).fill(120_000))
  assert.deepEqual(["", "x", "20", "-5", "0"].map(readTokens), Array(5).fill(undefined))
})
test("one reminder when code changed and nothing ran since", async () => {
  const { host, write, idle } = await open({}, { "package.json": '{"scripts":{"test":"x","dev":"y"}}' })
  await write("a.lua", "x"); assert.equal(await idle(), 1); assert.match(host.sent[0]!.text, /change to a\.lua works.*npm run test\./); assert.doesNotMatch(host.sent[0]!.text, /dev/); assert.ok(host.sent[0]!.description)
  await write("b.lua", "x"); assert.equal(await idle(), 1, "once per message")
  await host.fire("session.prompt", { sessionID: "s" }); assert.equal(await idle(), 1, "nothing changed since the new message")
  await write("c.lua", "x"); assert.equal(await idle(), 2)
})
test("a message sent while the agent works keeps the reminder", async () => {
  const { host, write, idle } = await open(); await write("a.lua", "x"); await host.fire("session.prompt", { sessionID: "s" }); assert.equal(await idle(), 1)
})
test("no reminder after a run, for texts, while a helper works, or when switched off", async () => {
  const ran = await open(); await ran.write("a.lua", "x"); await ran.shell("npm test"); assert.equal(await ran.idle(), 0)
  const looked = await open(); await looked.write("a.lua", "x"); await looked.shell("git diff && ls"); assert.equal(await looked.idle(), 1)
  const failed = await open(); await failed.write("a.lua", "x"); await failed.shell("npm test", 1); assert.equal(await failed.idle(), 1)
  const web = await open(); await web.write("a.lua", "x"); await web.call("studio_get_state", {}, { inside: true }); await web.call("execute", { code: "x" }); assert.equal(await web.idle(), 1, "a script that only looked something up")
  const studio = await open(); await studio.write("a.lua", "x"); await studio.call("studio_execute_luau", {}, { inside: true }); await studio.call("execute", { code: "x" }); assert.equal(await studio.idle(), 0)
  const setup = await open(); await setup.write("a.py", "x"); await setup.shell("npm install"); await setup.shell("python --version"); await setup.shell("python -c \"print(open('a.py').read())\""); assert.equal(await setup.idle(), 1)
  const text = await open(); await text.write("README.md", "x"); assert.equal(await text.idle(), 0)
  const waits = await open(); await waits.write("a.lua", "x"); assert.equal(await waits.idle([{ kind: "subagent", sessionID: "s" }]), 0); assert.equal(await waits.idle(), 1)
  const off = await open({ finish: false }); await off.write("a.lua", "x"); assert.equal(await off.idle(), 0)
})
test("a new syntax error is shown at once, an old one is not", async () => {
  const { write } = await open({}, { "old.json": "{" })
  assert.match(await write("a.json", '{"a": }'), /^done\nSyntax error[^]*a\.json/)
  assert.equal(await write("a.json", "{}"), "done"); assert.equal(await write("old.json", "{{"), "done"); assert.equal(await write("tsconfig.json", "{ // comment\n}"), "done")
  assert.equal(await (await open({ errors: false })).write("a.json", "{"), "done")
})
test("the third failure or identical call gets a hint, a success starts the count again", async () => {
  const { shell, call } = await open()
  await shell("npm test", 1, "one"); await shell("npm test", 1, "two"); assert.match(await shell("npm test", 1, "three"), /Third failure/); assert.equal(await shell("npm test", 1, "four"), "four")
  await shell("make", 1); await shell("make", 1); await shell("make"); assert.equal(await shell("make", 1), "out")
  for (const name of ["a.md", "b.md", "c.md"]) { await call("write", { path: name }); assert.equal(await shell("npx tsc"), "out", "the same good result after another change is no circle") }
  await call("read", { path: "x" }); await call("read", { path: "x" }, { text: "new" }); assert.equal(await call("read", { path: "x" }), "done"); assert.match(await call("read", { path: "x" }), /Third identical/)
})
test("what counts as code, as looking around, and as a target", () => {
  for (const file of ["a.ts", "b.mjs", "c.PY", "d.luau", "e.tsx"]) assert.ok(isCode(file), file)
  for (const file of ["a.md", "b.json", "c.css", "Makefile"]) assert.ok(!isCode(file), file)
  for (const file of ["a.css", "b.html", "c.tsx"]) assert.ok(isLook(file), file)
  for (const file of ["a.ts", "b.py", "c.md"]) assert.ok(!isLook(file), file)
  const changed = ["src/app.py"], script = (code: string) => [`python -c "${code}"`, `python - <<'EOF'\n${code}\nEOF`, `@'\n${code}\n'@ | python -`, `& "C:\\Py\\python.exe" -X utf8 -c "${code}"`]
  for (const command of ["ls -la", "git status; git diff", "cat a | grep b", "Get-ChildItem . | Select-Object Name", "cd x && rg y", 'rg "foo|bar" src', "npm install", "python -m pip install x", "node -v", "python --version", "Set-Content a.py 'x'", "rm a.py", "Start-Sleep 5", "$x = Get-Content app.py", "uv sync", "sudo apt-get install -y jq", "go mod tidy", "yarn", "npx --yes prettier --write .", "source .venv/bin/activate", "# only a comment", "ls # python app.py", "[IO.File]::ReadAllText('src/app.py')", "(Get-Content src/app.py).Length", "if (Test-Path x) { echo y }", "for f in *.py; do cat $f; done", "find . -name '*.py' -exec cat {} \\;", "FOO=1 ls", `node -e "console.log(require('fs').readFileSync('src/app.py','utf8'))"`, ...script("import json; print(open('app.py').read())")]) assert.ok(!proves(command, changed), command)
  for (const command of ["npm test", "cd x && node a.js", "cat a | python", "git status && make", "gitlab-runner x", 'bash -c "npm test"', "npm run build && echo ok", "$env:X='1'; python app.py", '& "C:\\Py\\python.exe" app.py', "& '.\\start.exe'", "python -m pytest -q", "pytest -v", "FOO=1 pytest", "sudo pytest", "if ($true) { npm test }", "(cd x && pytest)", "& $py app.py", "git ls-files | xargs python -m py_compile", "find . -name '*.py' -exec python {} \\;", `python -c "from src import run; run()"`, `node -e "fetch('http://localhost:3000')"`, ...script("from app import total; print(total(1))")]) assert.ok(proves(command, changed), command)
  for (const tool of ["execute", "read", "studio_get_state", "browser_find", "opencode_session_create"]) assert.ok(!reaches(tool), tool)
  for (const tool of ["studio_execute_luau", "ghidra_rename_function", "browser_click"]) assert.ok(reaches(tool), tool)
  assert.deepEqual(targets("patch", { patchText: "*** Begin Patch\n*** Update File: a.ts\n*** Move to: b.ts\n@@\n*** Add File: c.ts\r\n*** Delete File: d.ts" }), ["a.ts", "b.ts", "c.ts"])
  assert.deepEqual(targets("edit", { path: "a" }), ["a"]); for (const input of [null, "x", {}, { path: 1 }]) assert.deepEqual(targets("write", input), [])
})
test("a very long command is judged quickly", () => {
  for (const command of ["python " + "-a ".repeat(20000), "python " + "-X a ".repeat(20000), "a".repeat(200000), "\"a ".repeat(40000), "<<E\n".repeat(20000), "@'\n".repeat(20000), "a | ".repeat(20000), "$a = ".repeat(20000)]) {
    const start = performance.now(); proves(command, ["src/app.py"])
    assert.ok(performance.now() - start < 500, command.slice(0, 20))
  }
})
test("the project's own checks are found, and a broken file is no reason to fail", async () => {
  assert.deepEqual(await projectChecks(folder({ "package.json": '{"scripts":{"build":"b","test":"t","start":"s"}}', "pnpm-lock.yaml": "x" })), ["pnpm run test", "pnpm run build"])
  assert.deepEqual(await projectChecks(folder({ "package.json": "{", "go.mod": "x" })), ["go vet ./...", "go test ./..."]); assert.deepEqual(await projectChecks(folder()), [])
  assert.equal(await syntaxError(path.join(folder(), "gone.json"), "."), undefined); assert.equal(await syntaxError("a.ts", "."), undefined)
})
test("a changed look has to be seen, but only by a model that can", async () => {
  const blind = await open({}, {}, "blind"); await blind.write("a.css", "x"); assert.equal(await blind.idle(), 0)
  const unseen = await open(); await unseen.write("a.css", "x"); assert.equal(await unseen.idle(), 1); assert.match(unseen.host.sent[0]!.text, /^Your change to a\.css may look different/)
  const seen = await open(); await seen.write("a.css", "x"); await seen.call("read", { path: "shot.png" }, { text: picture }); assert.equal(await seen.idle(), 0)
  assert.match(finishNote(["a.tsx"], ["npm test"], ["a.tsx"]), /works\.[^]*npm test[^]*look different/)
})
test("rounds of looking and acting by hand get one hint, building and scripts do not", async () => {
  const look = (from: Awaited<ReturnType<typeof open>>) => from.call("read", { path: `${Math.random()}.png` }, { text: picture })
  const game = await open(), answers: string[] = []
  for (let round = 0; round < 9; round++) answers.push(await look(game))
  assert.deepEqual(answers.map(text => /by hand/.test(text)), [false, false, false, false, false, true, false, false, false])
  const site = await open(); for (let round = 0; round < 9; round++) { await site.write("a.css", `${round}`); assert.equal(await look(site), "") }
  const loop = await open(); for (let step = 0; step < 40; step++) await loop.call("game_click", { step }, { inside: true }); assert.equal(await loop.call("execute", { code: "loop" }), "done")
})
test("the model reads what a connected server can do", async () => {
  const host = await start(plugin, {})
  assert.deepEqual([...host.namespaces.keys()], ["big", "ghidra_mcp"]); assert.match(host.namespaces.get("ghidra_mcp")!, /open_file, xrefs$/)
  assert.match(serverNote(Array.from({ length: 90 }, (_, index) => `tool_${index}`)), /tool_59 and 30 more$/)
  assert.deepEqual(host.pinned(), ["ghidra_mcp_open_file", "ghidra_mcp_xrefs"], "a small server in full, a large one by its names")
  const off = await start(plugin, { coding: { rules: false } }); assert.equal(off.namespaces.size, 0); assert.deepEqual(off.pinned(), [])
})
test("Windows shells write letters of every language, and a script keeps its first line", () => {
  const run = (shell: string, command: string) => { const event = { shell, command, env: {} as Record<string, string | undefined> }; speakUtf8(event); return event }
  assert.match(run("C:\\x\\pwsh.exe", "ls").command, /^try \{ .*UTF8.*\} catch \{\}; ls$/); assert.equal(run("C:\\x\\powershell.exe", "param($a)").command, "param($a)")
  for (const start of ["using namespace System", "#requires -Version 7", "[CmdletBinding()]\nparam($a)", "# what it does\nparam($a)", "<# help #>\n\nusing module x", "begin { 1 } end { 2 }"]) assert.equal(run("pwsh", start).command, start)
  for (const start of ["# a comment\nls", "[Console]::Beep()", "[int]$x = 1", "ls # param(1)"]) assert.notEqual(run("pwsh", start).command, start)
  assert.equal(run("C:\\Git\\bash.exe", "ls").command, "ls"); assert.equal(run("bash", "ls").env.PYTHONIOENCODING, "utf-8")
})
test("a model that writes scripts hears twice about servers it has not used, always at the same place", async () => {
  const step = (name: string, input: object = {}) => [{ role: "assistant", content: [{ type: "tool-call", name, input }] }, { role: "tool", content: [{ type: "tool-result", result: { type: "text", value: "ok" } }] }], user = [{ role: "user", content: [{ type: "text", text: "hi" }] }]
  /** Before which steps the model hears of them. */
  const heard = (messages: object[], servers = ["ghidra"], working = true) => { const all = [...messages] as Sent[]; remindOf(all, servers, "NOTE", working); return all.filter(({ role }) => role !== "assistant").flatMap((message, index) => JSON.stringify(message).includes("NOTE") ? [index] : []) }
  const shells = (count: number) => Array.from({ length: count }, () => step("shell")).flat(), script = step("execute", { code: "return tools.ghidra.xrefs()" })
  assert.deepEqual(heard([...user, ...shells(2)]), []); assert.deepEqual(heard([...user, ...shells(3)]), [3]); assert.deepEqual(heard([...user, ...shells(3)], ["ghidra"], false), []); assert.deepEqual(heard([...user, ...shells(9)]), [3, 4])
  assert.deepEqual(heard([...user, ...shells(2), ...user, ...shells(2)]), []); assert.deepEqual(heard([...user, ...script, ...shells(5)]), []); assert.deepEqual(heard([...user, ...step("ghidra_xrefs"), ...shells(5)]), []); assert.deepEqual(heard([...user, ...shells(3), ...script, ...shells(5)]), [3], "it stays after the model listened")
  const host = await start(plugin, {}), ask = async (tools: object) => JSON.stringify((await host.fire("session.context", { sessionID: "s", agent: "build", model: { id: "x" }, system: [], tools, messages: [...user, ...shells(3)] as object[] })).messages.at(-1))
  assert.match(await ask({ execute: {} }), /ghidra_mcp \(open_file, xrefs\)/); assert.doesNotMatch(await ask({}), /ghidra_mcp/)
})
test("a slow search through a whole folder is pointed out once", async () => {
  const { shell } = await open()
  assert.doesNotMatch(await shell("Select-String -Path src\\*.ts -Pattern x"), /grep/); assert.doesNotMatch(await shell("Get-ChildItem -Recurse src; Select-String -Path a.ts x"), /grep/)
  assert.match(await shell("Get-ChildItem src -Recurse -File | Select-String -Pattern 'x'"), /`grep` tool/); assert.doesNotMatch(await shell("ls -r . | sls y"), /grep/)
  const off = await open({ errors: false }); assert.doesNotMatch(await off.shell("ls -r . | sls y"), /grep/)
})
test("a call that arrived as words is made again, but not for ever", async () => {
  const { host, write, idle } = await open(), says = (text: string) => { host.context.push({ type: "assistant", content: [{ type: "text", text }] }) }
  await write("a.py", "x"); says('Poprawiam. <｜DSML｜ calls> <｜DSML｜ invoke name="shell">')
  assert.equal(await idle(), 1); assert.match(host.sent[0]!.text, /was not run/); assert.match(host.sent[0]!.description!, /broken/)
  assert.equal(await idle(), 2); assert.equal(await idle(), 3); assert.equal(await idle(), 4); assert.match(host.sent[3]!.text, /works\. Use it/, "then the usual reminder")
  for (const text of ["<tool_call>{}", "<｜tool▁calls▁begin｜>", "<function=read>", "<|tool_calls|>"]) assert.ok(isRawCall(text), text)
  for (const text of ["Gotowe.", "Use `<button>` and a < b", "the function = x", "I call the tool <read>", "Strip the `<tool_call>` tags.", "```\n<|tool_calls|>\n```"]) assert.ok(!isRawCall(text), text)
})
test("a summary starts with the same words as the work, so it is not read again at full price", async () => {
  const host = await start(plugin, { models: { scout: { providerID: "a", id: "b" } } }, { s: {} })
  const system = async (kind: string) => (await host.fire(`session.${kind}`, { sessionID: "s", agent: "build", messages: [], tools: { subagent: { description: "Helpers:\n- scout: x" } }, system: [{ type: "text", text: "You are an AI agent running in OpenCode." }] })).system
  const work = await system("context"); assert.equal(work.length, 2); assert.ok(work[0]!.text.includes(rules))
  assert.deepEqual(await system("compaction"), work); assert.deepEqual(await system("generate"), work)
})
