import test from "node:test"
import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import * as gui from "../gui/shared.ts"
import * as server from "../src/settings.ts"

test("the desktop part reads numbers and roles exactly like the server", () => {
  assert.deepEqual(gui.roles, server.roles)
  assert.equal(gui.least, server.leastMemory)
  for (const text of ["120", "120k", "120 000", "120 tys.", "49", "50", "abc", "", "1.5", "99999999999"]) assert.equal(gui.readTokens(text), server.readTokens(text), text)
})
test("both languages of the desktop part have the same texts", () => {
  const keys = (language: string) => Object.keys(JSON.parse(readFileSync(new URL(`../gui/locales/${language}.json`, import.meta.url), "utf8"))).sort()
  assert.deepEqual(keys("en"), keys("pl"))
})
