import { createHash } from "node:crypto"
import path from "node:path"
import type { Plugin } from "@opencode/plugin"
import { isCode, isLook, outside, projectChecks, proves, reaches, remindOf, syntaxError, targets, type Sent } from "./checks.ts"
import { addRules, brokenNote, byHandNote, finishNote, forgottenNote, isRawCall, rawCallNote, serverNote, slowNote, stuckNote } from "./prompts.ts"
import type { Coding } from "./settings.ts"

type Context = Parameters<Parameters<typeof Plugin.define>[0]["setup"]>[0]
/** What one session did since the user's last message. */
interface Turn {
  /** Code that changed and has not run since. */
  unchecked: Set<string>
  /** Files that change how something looks, and no picture was looked at since. */
  unseen: Set<string>
  reminded: boolean
  /** Calls that keep ending the same way. */
  repeats: Map<string, number>
  /** Steps that looked at the screen or worked another program by hand, and the last of them. A script that loops is one step. */
  rounds: number
  round: string
  /** Heard once that it searches the slow way. */
  slow: boolean
}

/** The window with which OpenCode summarises at `tokens`: it keeps 15% of the window free, and at least 16,000 tokens. */
export const windowFor = (tokens: number) => Math.max(tokens + 16_000, Math.ceil(tokens / 0.85))
const media = ["generate_image", "generate_video"]
/** Skills that Claude.ai copies here. Most are for tools of the Claude app that OpenCode does not have. */
const synced = /[\\/]\.claude[\\/]skills[\\/]synced[\\/]/
/** So many tools of MCP servers are shown with their arguments. Each takes about 100 tokens of every request, and a large server has hundreds. */
const shown = 24
/** So many rounds by hand are worth a script. */
const many = 6
/** MCP servers appear among the tools under their name with other signs replaced. */
const plain = (name: string) => name.toLowerCase().replace(/[^a-z0-9]/g, "_")
/** PowerShell searching through a folder with everything in it. */
const slowSearch = /\s-r(ec\w*)?\b[^;\n]*\|\s*(select-string|sls)\b/i
/** What may only stand at the beginning of a script, with comments before it at most. */
const beginning = /^(\s|#(?!requires)[^\n]*(\n|$)|<#[^]*?#>)*(#requires|(using|param|begin|process|dynamicparam|end|clean)\b|\[\w[\w.]*\()/i
/**
 * Windows shells write in an old code page, so the agent reads rubbish instead of ż or é, and what it pipes into a program arrives broken.
 * The usual UTF8 of .NET would put a mark in front of the piped text, which many programs trip over, so it is the one without.
 * No command and no method is called for it, because a permission request would list those too.
 * Only what Python prints is changed, not how it opens files: a program must not work here and then fail for the user.
 */
export function speakUtf8(shell: { command: string; shell: string; env: Record<string, string | undefined> }): void {
  shell.env.PYTHONIOENCODING ??= "utf-8"
  if (/(powershell|pwsh)(\.exe)?$/i.test(shell.shell) && !beginning.test(shell.command)) shell.command = `try { [Console]::OutputEncoding = $OutputEncoding = [Text.UTF8Encoding]$false } catch {}; ${shell.command}`
}

/** Makes the agent itself code better, with or without helpers. `settings` is asked each time, because they change while OpenCode runs. */
export async function coding(ctx: Context, settings: () => Coding, title: (kind: "finish" | "rawCall") => string): Promise<void> {
  const uses = (part: Exclude<keyof Coding, "on">) => settings().on && settings()[part]
  const turns = new Map<string, Turn>()
  const turn = (sessionID: string) => {
    if (!turns.has(sessionID)) turns.set(sessionID, { unchecked: new Set(), unseen: new Set(), reminded: false, repeats: new Map(), rounds: 0, round: "", slow: false })
    return turns.get(sessionID)!
  }
  const absolute = (file: string) => path.resolve(ctx.location.directory, file)
  /** A script for one use, outside the project. */
  const throwaway = (file: string) => /[\\/]te?mp[\\/]/i.test(file) && !file.toLowerCase().startsWith(ctx.location.directory.toLowerCase())
  /** A model without eyes cannot be asked to look. */
  const seesPictures = async (sessionID: string) => {
    try {
      const { model } = await ctx.session.get({ sessionID })
      return !!model && (await ctx.model.list()).data.some(item => item.providerID === model.providerID && item.id === model.id && item.capabilities.input.includes("image"))
    } catch { return false }
  }

  let servers: string[] = []
  /** What each connected server can do. */
  const offers = new Map<string, string[]>()
  await ctx.mcp.transform(editor => { servers = editor.list().map(([name]) => plain(name)) })
  await ctx.tool.transform(editor => {
    if (uses("lean")) for (const name of media) editor.remove(name)
    offers.clear()
    const own = editor.list().filter(({ options }) => options?.namespace && servers.includes(plain(options.namespace)))
    for (const { name, options } of own) offers.set(options!.namespace!, [...offers.get(options!.namespace!) ?? [], name])
    if (!uses("rules")) return
    for (const [name, tools] of offers) editor.namespace({ name, description: serverNote(tools) })
    // Pinned, and not taken out of Code Mode: there a script can still call them in a loop.
    let room = shown
    for (const [name, { length }] of [...offers].sort(([, one], [, two]) => one.length - two.length)) if ((room -= length) >= 0) for (const { id, options } of own) if (options!.namespace === name && options!.codemode === true) editor.update(id, tool => { tool.options = { ...tool.options, codemode: { pinned: true } } })
  })
  // The user can still start them by name.
  await ctx.skill.transform(editor => { if (uses("lean")) for (const { id, path: file } of editor.list()) if (synced.test(file)) editor.update(id, skill => { skill.autoinvoke = false }) })
  await ctx.model.transform(editor => {
    const memoryLimit = windowFor(settings().memory)
    if (uses("memory")) for (const { providerID, id, limit } of editor.list()) if (Math.max(limit.context, limit.input ?? 0) > memoryLimit) editor.update(providerID, id, model => {
      model.limit.context = Math.min(model.limit.context, memoryLimit)
      if (model.limit.input) model.limit.input = Math.min(model.limit.input, memoryLimit)
    })
  })
  // A message sent while the agent works must not hide that its change is unchecked.
  await ctx.session.hook("prompt", event => { const now = turns.get(event.sessionID); if (now) { now.reminded = false; now.repeats.clear(); now.rounds = 0 } })
  // The summary and other requests about a conversation start with the same words as the work itself, or the model reads all of it again at full price.
  for (const kind of ["context", "compaction", "generate"] as const) await ctx.session.hook(kind, event => {
    if (uses("rules")) addRules(event.system)
    if (uses("errors") && event.tools.execute && offers.size) remindOf(event.messages as unknown as Sent[], [...offers.keys()], forgottenNote([...offers]), kind === "context")
  })

  await ctx.shell.hook("create.before", event => { if (settings().on && process.platform === "win32") speakUtf8(event) })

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
    for (const file of files) { if (isCode(file)) now.unchecked.add(file); if (isLook(file)) now.unseen.add(file) }
    const picture = Array.isArray(event.result.content) && event.result.content.some(part => part.type === "file" && part.mime.startsWith("image/"))
    if (picture) now.unseen.clear()
    // Building, looking and building again is no repetition.
    if (files.some(file => !throwaway(absolute(file)))) now.rounds = 0
    else if ((picture || outside(event.tool)) && now.round !== event.messageID) { now.round = event.messageID; now.rounds++ }
    // After a change the same call is a new question, even when the answer stays the same. Failures still count.
    if (files.length) for (const key of now.repeats.keys()) if (!key.startsWith("failed ")) now.repeats.delete(key)
    const { exit } = (event.result.metadata ?? {}) as { exit?: number }
    const command = event.tool === "shell" ? String((event.input as { command?: unknown } | null)?.command ?? "") : ""
    // What a script in Code Mode calls arrives here by itself, so the script as such proves nothing. A server in the background has no exit code yet.
    if (command ? !exit && proves(command, now.unchecked) : reaches(event.tool)) now.unchecked.clear()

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
      if (!now.slow && slowSearch.test(command)) { now.slow = true; notes.push(slowNote) }
      // A note on a call inside a script reaches only the script, so it waits for the script itself.
      if (now.rounds === many && !event.codemode) { notes.push(byHandNote(now.rounds)); now.rounds++ }
    }
    if (!notes.length) return
    const { content } = event.result
    event.result = { ...event.result, content: [...typeof content === "string" ? [{ type: "text" as const, text: content }] : content ?? [], { type: "text", text: notes.join("\n\n") }] }
  })
  /** Broken calls in a row, so that a gateway that breaks every one does not keep the model busy for ever. */
  const rawCalls = new Map<string, number>()
  await ctx.session.hook("experimental.idle", async event => {
    const now = turns.get(event.sessionID)
    // A helper that still works wakes this session again, and this hook with it.
    if (event.background.some(work => work.kind === "subagent" && work.sessionID === event.sessionID)) return
    if (uses("errors")) {
      const last = (await ctx.session.context({ sessionID: event.sessionID }).catch(() => [])).findLast(message => message.type === "assistant")
      const times = rawCalls.get(event.sessionID) ?? 0
      if (last?.type === "assistant" && times < 3 && last.content.some(part => part.type === "text" && isRawCall(part.text))) {
        rawCalls.set(event.sessionID, times + 1)
        return void await ctx.session.synthetic({ sessionID: event.sessionID, text: rawCallNote, description: title("rawCall") })
      }
      rawCalls.delete(event.sessionID)
    }
    const unseen = uses("finish") && now?.unseen.size && await seesPictures(event.sessionID) ? [...now.unseen] : []
    if (!uses("finish") || !now || !(now.unchecked.size || unseen.length) || now.reminded) { turns.delete(event.sessionID); return }
    now.reminded = true
    await ctx.session.synthetic({ sessionID: event.sessionID, text: finishNote([...now.unchecked], await projectChecks(ctx.location.directory), unseen), description: title("finish") })
  })
}
