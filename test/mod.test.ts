import test from "node:test"
import assert from "node:assert/strict"
import plugin from "../src/index.ts"
import { policy } from "../src/prompts.ts"
import { defaults, normalize, roles } from "../src/settings.ts"
import { start } from "./host.ts"

const fast = { providerID: "openrouter", id: "small/fast" }, coder = { providerID: "openrouter", id: "good/coder", variant: "high" }
const both = { models: { scout: fast, worker: coder } }
const last = (agent: { permissions: { action: string; resource: string; effect: string }[] }, action: string, resource = "*") => agent.permissions.findLast(rule => rule.action === action && rule.resource === resource)?.effect
const list = (...ids: string[]) => ({ subagent: { description: `Spawns an agent.\n\nAvailable subagents:${ids.map(id => `\n- ${id}: text`).join("")}`, input: {} } })
const ask = async (host: Awaited<ReturnType<typeof start>>, tools: object) => (await host.fire("session.context", { agent: "build", tools, system: [] as { text: string }[] })).system.map(part => part.text).join()

test("damaged settings fall back to the defaults, and a half-written model counts as none", () => {
  for (const value of [null, "x", { on: 1, language: "xx", delegate: 3, models: { scout: { id: "a" }, worker: null, boss: fast } }]) assert.deepEqual(normalize(value), defaults)
  assert.deepEqual(normalize({ models: { scout: { ...fast, variant: "" }, heavy: { ...coder, extra: 1 } } }).models, { scout: fast, heavy: coder })
})
test("without a model for any role, and switched off, OpenCode stays as it is", async () => {
  for (const saved of [{}, { ...both, on: false }]) {
    const host = await start(plugin, { ...saved, coding: { on: false } })
    assert.equal(host.agent("scout"), undefined); assert.equal(host.agent("explore").hidden, false); assert.equal(host.agent("plan").permissions.length, 2)
    assert.equal(await ask(host, list("explore", "general")), "")
    const input = { agent: "explore", prompt: "x", model: "a/b" }
    assert.equal((await host.fire("tool.execute.before", { tool: "subagent", input })).input, input)
  }
})
test("a role with a model becomes an agent with OpenCode's limits, and the built-in twins step back", async () => {
  const { agent } = await start(plugin, both)
  assert.deepEqual(agent("scout").model, fast); assert.deepEqual(agent("worker").model, coder); assert.equal(agent("planner"), undefined)
  assert.equal(last(agent("scout"), "shell"), "deny"); assert.equal(last(agent("scout"), "edit"), "deny"); assert.equal(last(agent("scout"), "*"), "deny")
  assert.equal(last(agent("worker"), "read", "*.env"), "ask"); assert.equal(last(agent("worker"), "subagent"), "deny"); assert.equal(last(agent("worker"), "shell"), undefined)
  assert.equal(agent("explore").hidden, true); assert.deepEqual(agent("explore").model, fast); assert.deepEqual(agent("general").model, coder)
  assert.equal(last(agent("plan"), "subagent", "worker"), "deny"); assert.equal(last(agent("plan"), "subagent", "scout"), undefined)
  const alone = await start(plugin, { models: { scout: fast } })
  assert.equal(alone.agent("explore").hidden, true); assert.equal(alone.agent("general").hidden, false, "nothing replaces it")
})
test("rules hold even when the user's configuration allows everything", async () => {
  const host = await start(plugin, { models: { ...both.models, heavy: coder } })
  const judge = async (agent: string, action: string, resource = "*", effect = "allow", metadata?: object) => (await host.fire("permission.evaluate", { agent, action, resources: [resource], effect, metadata })).effect
  assert.equal(await judge("scout", "shell"), "deny"); assert.equal(await judge("scout", "edit"), "deny")
  for (const action of ["filesystem_write_file", "opencode_api", "generate_image"]) assert.equal(await judge("scout", action), "deny", "tools of MCP servers and paid ones can do more than read")
  for (const action of ["read", "grep", "glob", "execute", "webfetch", "websearch"]) assert.equal(await judge("scout", action), "allow")
  assert.equal(await judge("scout", "webfetch", "https://x.y", "allow", { method: "GET" }), "allow"); assert.equal(await judge("scout", "webfetch", "https://x.y", "allow", { method: "POST" }), "deny", "sending is no reading"); assert.equal(await judge("worker", "webfetch", "https://x.y", "allow", { method: "POST" }), "allow")
  const call = (agent: string, tool: string) => host.fire("tool.execute.before", { agent, tool, input: {} })
  for (const tool of ["automation_delete", "ghidra_rename", "write"]) await assert.rejects(call("scout", tool), /only read/, "also what never asks for permission")
  for (const tool of ["read", "execute", "fetch"]) await call("scout", tool)
  for (const agent of ["worker", "build"]) await call(agent, "automation_delete")
  assert.equal(await judge("scout", "external_directory", "*", "ask"), "ask", "a question stays a question")
  assert.equal(await judge("plan", "subagent", "worker"), "deny"); assert.equal(await judge("plan", "subagent", "scout"), "allow"); assert.equal(await judge("build", "subagent", "worker"), "allow"); assert.equal(await judge("worker", "edit"), "allow")
  assert.equal(await judge("planner", "shell"), "allow", "an agent of the user that only shares the name")
  for (const helper of ["scout", "worker", "heavy"]) assert.equal(await judge(helper, "subagent", "worker"), "deny", "no helper starts another, or a scout would write through a worker")
  assert.equal(await judge("build", "subagent", "heavy"), "ask"); assert.equal(await judge("plan", "subagent", "heavy"), "deny"); assert.equal(await judge("build", "subagent", "heavy", "deny"), "deny", "a rule of the user that denies stays")
  await host.rpc.settings({ change: { askHeavy: false } }, { error: assert.fail }); assert.equal(await judge("build", "subagent", "heavy"), "allow")
})
test("the main session hears only about helpers it can start", async () => {
  const host = await start(plugin, both)
  const text = await ask(host, list("scout", "worker"))
  assert.match(text, /helpers \(scout, worker\)/); assert.doesNotMatch(text, /- planner:|heavy/)
  assert.doesNotMatch(await ask(host, list("scout")), /worker|One writer/)
  assert.equal(await ask(host, {}), "", "a helper cannot start others")
  const nested = await start(plugin, both, { child: { parentID: "main" } })
  assert.equal((await nested.fire("session.context", { sessionID: "child", tools: list("scout"), system: [] as object[] })).system.length, 0, "a subagent of the user does not lead")
})
test("the model the user picked wins over the main session and over the one a helper started with", async () => {
  const host = await start(plugin, both, { old: { model: { ...coder, id: "previous" } }, same: { model: coder }, plain: { model: { ...fast, variant: "default" } } })
  const model = async (input: object) => ((await host.fire("tool.execute.before", { tool: "subagent", input })).input as { model?: string }).model
  assert.equal(await model({ agent: "worker", prompt: "x", model: "expensive/one" }), "openrouter/good/coder#high")
  assert.equal(await model({ agent: "scout", prompt: "x" }), "openrouter/small/fast")
  assert.equal(await model({ agent: "worker", sessionID: "old" }), "openrouter/good/coder#high")
  assert.equal(await model({ agent: "worker", sessionID: "same" }), undefined, "switching to the same model would only cost the cache")
  assert.equal(await model({ agent: "scout", sessionID: "plain" }), undefined)
  assert.equal(await model({ agent: "worker", sessionID: "gone" }), "openrouter/good/coder#high", "OpenCode reports the missing session itself")
  assert.equal(await model({ agent: "reviewer", model: "a/b" }), "a/b", "agents of the user are left alone")
})
test("a change from another folder arrives with the next message", async () => {
  const host = await start(plugin, both)
  host.change({ models: { heavy: coder } })
  await host.fire("session.prompt", {})
  assert.equal(host.agent("scout"), undefined); assert.deepEqual(host.agent("heavy").model, coder)
})
test("changing one role keeps what another window saved for the others", async () => {
  const host = await start(plugin, {})
  host.change({ models: { scout: fast } })
  const send = async (change: object) => (await host.rpc.settings({ change }, { error: assert.fail })).settings
  assert.deepEqual((await send({ models: { worker: coder } })).models, { scout: fast, worker: coder }); assert.deepEqual(host.agent("worker").model, coder)
  assert.deepEqual((await send({ models: { scout: null } })).models, { worker: coder }); assert.equal((await send({ delegate: "often" })).delegate, "often")
})
test("each way of handing out work has its own rules and stays short", () => {
  const texts = (["asked", "worth", "often"] as const).map(way => policy(roles, way)!)
  assert.equal(new Set(texts).size, 3); assert.match(texts[0]!, /only when the user asks/); assert.doesNotMatch(texts[0]!, /give it to heavy|Hand it over when/)
  for (const text of texts) assert.ok(text.length < 3600, String(text.length)) // about 800 tokens in every request
  assert.equal(policy([], "worth"), undefined)
})
