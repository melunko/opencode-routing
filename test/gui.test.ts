import test from "node:test"
import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import * as gui from "../gui/shared.ts"
import * as server from "../src/settings.ts"

test("the window reads numbers and roles exactly like the server", () => {
  assert.deepEqual(gui.roles, server.roles)
  assert.equal(gui.least, server.leastMemory)
  for (const text of ["120", "120k", "120 000", "120 tys.", "49", "50", "abc", "", "1.5", "99999999999"]) assert.equal(gui.readTokens(text), server.readTokens(text), text)
})
test("both languages of the window say the same", () => {
  const words = (language: string) => JSON.parse(readFileSync(new URL(`../gui/locales/${language}.json`, import.meta.url), "utf8")) as Record<string, string>
  const en = words("en"), pl = words("pl")
  assert.deepEqual(Object.keys(en).sort(), Object.keys(pl).sort())
  for (const key of Object.keys(en)) assert.deepEqual(pl[key]!.match(/\{\{\w+\}\}/g)?.sort(), en[key]!.match(/\{\{\w+\}\}/g)?.sort(), key)
})
test("what can be a helper, and what it costs", () => {
  const model = (change: Partial<gui.Model> = {}): gui.Model => ({ id: "a/b", providerID: "p", name: "B", status: "active", enabled: true, capabilities: { tools: true }, variants: [{ id: "low" }], cost: [{ input: 0.1, output: 0.5 }], time: { released: 0 }, ...change })
  assert.ok(gui.usable(model())); for (const change of [{ enabled: false }, { status: "deprecated" }, { capabilities: { tools: false } }, { type: "image" }]) assert.ok(!gui.usable(model(change)))
  const money = (amount: number) => `$${amount}`
  assert.equal(gui.price(model(), money), "$0.1 / $0.5"); assert.equal(gui.price(model({ cost: [{ input: 0, output: 0 }] }), money), ""); assert.equal(gui.price(model({ cost: [] }), money), "")
  assert.ok(gui.available({ providerID: "p", id: "a/b", variant: "low" }, [model()])); assert.ok(!gui.available({ providerID: "p", id: "a/b", variant: "max" }, [model()])); assert.ok(!gui.available({ providerID: "x", id: "a/b" }, [model()]))
})
test("a pasted technical name finds that model at every provider", () => {
  const model = (providerID: string, id: string, name = "Flash"): gui.Model => ({ id, providerID, name, status: "active", enabled: true, capabilities: { tools: true }, variants: [], cost: [], time: { released: 0 } })
  const models = [model("openrouter", "deepseek/deepseek-v4.1-flash-1214"), model("openrouter", "deepseek/deepseek-v4.1-flash-1214:tee", "Flash TEE"), model("nano-gpt", "deepseek/deepseek-v4.1-flash-1214"), model("nano-gpt", "TEE/deepseek-v4.1-flash-1214"), model("nano-gpt", "deepseek/deepseek-v4.1-flash-1214-uncensored", "Uncensored"), model("venice", "deepseek-v4-1-flash-1214")]
  const found = (text: string) => { const { groups, dropped } = gui.find(text, models, id => id); return [groups.map(group => group.models.map(item => `${item.providerID} ${item.id}`)), dropped] }
  const three = [["nano-gpt deepseek/deepseek-v4.1-flash-1214", "openrouter deepseek/deepseek-v4.1-flash-1214", "venice deepseek-v4-1-flash-1214"]]
  assert.deepEqual(found("deepseek/deepseek-v4.1-flash-1214:nitro"), [three, ":nitro"])
  for (const text of [" deepseek/deepseek-v4.1-flash-1214\n", "openrouter/deepseek/deepseek-v4.1-flash-1214", "https://openrouter.ai/deepseek/deepseek-v4.1-flash-1214"]) assert.deepEqual(found(text), [three, ""], text)
  assert.deepEqual(found("deepseek/deepseek-v4.1-flash-1214:tee"), [[["openrouter deepseek/deepseek-v4.1-flash-1214:tee"]], ""])
  assert.deepEqual(found("uncensored nano"), [[["nano-gpt deepseek/deepseek-v4.1-flash-1214-uncensored"]], ""])
  assert.equal(gui.find("flash 1214", models, id => id).groups.length, 3)
  for (const text of ["", " / ", "none/such-model"]) assert.deepEqual(found(text), [[], ""], text)
})
