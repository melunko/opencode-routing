import test from "node:test"
import assert from "node:assert/strict"
import fs from "node:fs"
import os from "node:os"
import path from "node:path"
import plugin from "../src/index.ts"
import { isCode, onlyLooks, projectChecks, syntaxError, targets } from "../src/checks.ts"
import { addRules, rules } from "../src/prompts.ts"
import { defaults, normalize, parts, readTokens, type Coding } from "../src/settings.ts"
import { start } from "./host.ts"

const folder = (files: Record<string, string> = {}) => {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), "routing-"))
  for (const [name, text] of Object.entries(files)) fs.writeFileSync(path.join(directory, name), text)
  process.on("exit", () => fs.rmSync(directory, { recursive: true, force: true }))
  return directory
}
const open = async (coding: Partial<Coding> = {}, files: Record<string, string> = {}) => {
  const directory = folder(files), host = await start(plugin, { coding }, {}, directory)
  let calls = 0
  /** Runs one tool call as OpenCode does, with the file change between the two hooks, and returns what the model reads. */
  const call = async (tool: string, input: object, { exit, change, text = "done" }: { exit?: number; change?: Record<string, string>; text?: string } = {}) => {
    const id = `call-${++calls}`
    await host.fire("tool.execute.before", { tool, input, id, sessionID: "s" })
    for (const [name, content] of Object.entries(change ?? {})) fs.writeFileSync(path.join(directory, name), content)
    const event = await host.fire("tool.execute.after", { tool, input, id, sessionID: "s", status: "completed", result: { content: text, metadata: exit === undefined ? {} : { exit } } as { content: string | { text: string }[] } })
    return typeof event.result.content === "string" ? event.result.content : event.result.content.map(part => part.text).join("\n")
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
  const { settings } = await host.rpc.settings({ change: { coding: { lean: false } } }, { error: assert.fail })
  assert.deepEqual(settings.coding, { ...defaults.coding, lean: false }); assert.equal(settings.on, true)
  assert.ok(host.tools().includes("generate_image"), "applied without a restart")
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
  await write("a.lua", "x"); assert.equal(await idle(), 1); assert.match(host.sent[0]!.text, /changed a\.lua.*npm run test\)/); assert.doesNotMatch(host.sent[0]!.text, /dev/); assert.ok(host.sent[0]!.description)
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
  const studio = await open(); await studio.write("a.lua", "x"); await studio.call("execute", { code: "x" }); assert.equal(await studio.idle(), 0)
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
  for (const command of ["ls -la", "git status; git diff", "cat a | grep b", "Get-ChildItem . | Select-Object Name", "cd x && rg y", 'rg "foo|bar" src']) assert.ok(onlyLooks(command), command)
  for (const command of ["npm test", "cd x && node a.js", "cat a | python", "git status && make", "gitlab-runner x", 'bash -c "npm test"']) assert.ok(!onlyLooks(command), command)
  assert.deepEqual(targets("patch", { patchText: "*** Begin Patch\n*** Update File: a.ts\n*** Move to: b.ts\n@@\n*** Add File: c.ts\r\n*** Delete File: d.ts" }), ["a.ts", "b.ts", "c.ts"])
  assert.deepEqual(targets("edit", { path: "a" }), ["a"]); for (const input of [null, "x", {}, { path: 1 }]) assert.deepEqual(targets("write", input), [])
})
test("the project's own checks are found, and a broken file is no reason to fail", async () => {
  assert.deepEqual(await projectChecks(folder({ "package.json": '{"scripts":{"build":"b","test":"t","start":"s"}}', "pnpm-lock.yaml": "x" })), ["pnpm run test", "pnpm run build"])
  assert.deepEqual(await projectChecks(folder({ "package.json": "{", "go.mod": "x" })), ["go vet ./...", "go test ./..."]); assert.deepEqual(await projectChecks(folder()), [])
  assert.equal(await syntaxError(path.join(folder(), "gone.json"), "."), undefined); assert.equal(await syntaxError("a.ts", "."), undefined)
})
test("each part has a name and a help text", async () => { const { dictionaries } = await import("../src/i18n.ts"); for (const words of Object.values(dictionaries)) for (const part of parts) assert.ok(words[part] && words[`${part}Help`]) })
