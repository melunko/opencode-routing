import { createHash } from "node:crypto"
import path from "node:path"
import type { Plugin } from "@opencode/plugin"
import { isCode, onlyLooks, projectChecks, syntaxError, targets } from "./checks.ts"
import { addRules, brokenNote, finishNote, stuckNote } from "./prompts.ts"
import type { Coding } from "./settings.ts"

type Context = Parameters<Parameters<typeof Plugin.define>[0]["setup"]>[0]
/** What one session did since the user's last message. */
interface Turn { /** Code that changed and has not run since. */ unchecked: Set<string>; reminded: boolean; /** Calls that keep ending the same way. */ repeats: Map<string, number> }

/** The window with which OpenCode summarises at `tokens`: it keeps 15% of the window free, and at least 16,000 tokens. */
export const windowFor = (tokens: number) => Math.max(tokens + 16_000, Math.ceil(tokens / 0.85))
const media = ["generate_image", "generate_video"]

/** Makes the agent itself code better, with or without helpers. `settings` is asked each time, because they change while OpenCode runs. */
export async function coding(ctx: Context, settings: () => Coding, title: () => string): Promise<void> {
  const uses = (part: Exclude<keyof Coding, "on">) => settings().on && settings()[part]
  const turns = new Map<string, Turn>()
  const turn = (sessionID: string) => {
    if (!turns.has(sessionID)) turns.set(sessionID, { unchecked: new Set(), reminded: false, repeats: new Map() })
    return turns.get(sessionID)!
  }
  const absolute = (file: string) => path.resolve(ctx.location.directory, file)

  await ctx.tool.transform(editor => { if (uses("lean")) for (const name of media) editor.remove(name) })
  await ctx.model.transform(editor => {
    const memoryLimit = windowFor(settings().memory)
    if (uses("memory")) for (const { providerID, id, limit } of editor.list()) if (Math.max(limit.context, limit.input ?? 0) > memoryLimit) editor.update(providerID, id, model => {
      model.limit.context = Math.min(model.limit.context, memoryLimit)
      if (model.limit.input) model.limit.input = Math.min(model.limit.input, memoryLimit)
    })
  })
  // A message sent while the agent works must not hide that its change is unchecked.
  await ctx.session.hook("prompt", event => { const now = turns.get(event.sessionID); if (now) { now.reminded = false; now.repeats.clear() } })
  await ctx.session.hook("context", event => { if (uses("rules")) addRules(event.system) })

  /** Files that were broken before the call: their errors are not news. */
  const broken = new Map<string, Set<string>>()
  await ctx.tool.hook("execute.before", async event => {
    if (!uses("errors")) return
    const files = targets(event.tool, event.input).map(absolute)
    const errors = await Promise.all(files.map(file => syntaxError(file, ctx.location.directory)))
    if (errors.some(Boolean)) broken.set(event.id, new Set(files.filter((_, index) => errors[index])))
  })
  await ctx.tool.hook("execute.after", async event => {
    const before = broken.get(event.id)
    broken.delete(event.id)
    if (event.status !== "completed") return
    const now = turn(event.sessionID), notes: string[] = []
    const files = targets(event.tool, event.input)
    for (const file of files) if (isCode(file)) now.unchecked.add(file)
    // After a change the same call is a new question, even when the answer stays the same. Failures still count.
    if (files.length) for (const key of now.repeats.keys()) if (!key.startsWith("failed ")) now.repeats.delete(key)
    const { exit } = (event.result.metadata ?? {}) as { exit?: number }
    const command = event.tool === "shell" ? String((event.input as { command?: unknown } | null)?.command ?? "") : ""
    // Code Mode reaches other programs, such as a game editor, so it may have run the change too. A server in the background has no exit code yet.
    if (event.tool === "execute" || command && !exit && !onlyLooks(command)) now.unchecked.clear()

    if (uses("errors")) {
      const errors = await Promise.all(files.map(async file => before?.has(absolute(file)) ? undefined : [file, await syntaxError(absolute(file), ctx.location.directory)] as const))
      const found = errors.flatMap(entry => entry?.[1] ? [`${entry[0]}\n${entry[1]}`] : [])
      if (found.length) notes.push(brokenNote(found.join("\n")))
      const { content } = event.result
      // A failing command counts by itself, since its output changes with every attempt; other calls count when nothing about them changes.
      const key = command && exit ? `failed ${command}` : createHash("sha1").update(JSON.stringify([event.tool, event.input, content])).digest("base64") // outputs are large, and a long turn has hundreds
      if (command && !exit) now.repeats.delete(`failed ${command}`)
      const count = (now.repeats.get(key) ?? 0) + 1
      now.repeats.set(key, count)
      if (count === 3) notes.push(stuckNote(!!exit))
    }
    if (!notes.length) return
    const { content } = event.result
    event.result = { ...event.result, content: [...typeof content === "string" ? [{ type: "text" as const, text: content }] : content ?? [], { type: "text", text: notes.join("\n\n") }] }
  })
  await ctx.session.hook("experimental.idle", async event => {
    const now = turns.get(event.sessionID)
    // A helper that still works wakes this session again, and this hook with it.
    if (event.background.some(work => work.kind === "subagent" && work.sessionID === event.sessionID)) return
    if (!uses("finish") || !now?.unchecked.size || now.reminded) { turns.delete(event.sessionID); return }
    now.reminded = true
    await ctx.session.synthetic({ sessionID: event.sessionID, text: finishNote([...now.unchecked], await projectChecks(ctx.location.directory)), description: title() })
  })
}
