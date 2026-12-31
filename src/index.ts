import { Plugin } from "@opencode/plugin"
import { addAgents, limit, refusal } from "./agents.ts"
import { coding } from "./coding.ts"
import { policy } from "./prompts.ts"
import { ModRPC } from "./rpc.ts"
import { active, normalize, roles, type Choice, type Settings } from "./settings.ts"

/** What the user sees in the conversation when the agent is told to go on. */
const reminders = {
  finish: { en: "Better coding: check before you finish", pl: "Lepsze kodowanie: sprawdź, zanim skończysz" },
  rawCall: { en: "Better coding: a tool call arrived broken, the agent repeats it", pl: "Lepsze kodowanie: wywołanie narzędzia przyszło zepsute, agent je powtarza" },
}
const same = (one: Choice | undefined, two: Choice) => one?.providerID === two.providerID && one.id === two.id && (one.variant ?? "default") === (two.variant ?? "default")
export default Plugin.define({
  id: "opencode-routing",
  async setup(ctx) {
    let settings = normalize(await ctx.storage.get("settings"))
    await ctx.agent.transform(editor => addAgents(editor, settings))
    // Every open folder has its own instance of this plugin and all share one storage, so read before deciding anything.
    const load = async () => {
      const saved = normalize(await ctx.storage.get("settings"))
      if (JSON.stringify(saved) === JSON.stringify(settings)) return
      settings = saved
      await Promise.all([ctx.agent.reload(), ctx.tool.reload(), ctx.model.reload(), ctx.skill.reload()])
    }
    const session = (sessionID: string) => ctx.session.get({ sessionID }).catch(() => undefined)
    // Before the first request of a turn, so the list of helpers in it is already right.
    await ctx.session.hook("prompt", load)
    await coding(ctx, () => settings.coding, kind => reminders[kind][settings.language])
    for (const kind of ["context", "compaction", "generate"] as const) await ctx.session.hook(kind, async event => {
      // OpenCode has written the helpers this agent may start into the description by now.
      const listed = event.tools.subagent?.description ?? ""
      const text = policy(active(settings).filter(role => listed.includes(`\n- ${role}: `)), settings.delegate)
      // A subagent of the user may start helpers too, but it does not lead and cannot talk to the user.
      if (text && !(await session(event.sessionID))?.parentID) event.system.push({ type: "text", text })
    })
    // The model the user picked always wins: over one the main session passes, and over the one a continued helper started with.
    await ctx.tool.hook("execute.before", async event => {
      const reason = refusal(settings, event)
      if (reason) throw new Error(reason)
      if (event.tool !== "subagent" || !event.input || typeof event.input !== "object") return
      await load()
      const { model: _, ...input } = event.input as { agent?: string; sessionID?: string; model?: string }
      const role = roles.find(item => item === input.agent)
      const choice = role && settings.on && settings.models[role]
      if (!choice) return
      const running = input.sessionID ? (await session(input.sessionID))?.model : undefined
      event.input = same(running, choice) ? input : { ...input, model: `${choice.providerID}/${choice.id}${choice.variant ? `#${choice.variant}` : ""}` }
    })
    await ctx.permission.hook("evaluate", event => {
      if (event.effect === "deny") return
      const found = limit(settings, event)
      if (found) { event.effect = found.effect; event.message ??= found.message }
    })
    await ctx.rpc.register(ModRPC, {
      settings: async (value, request) => {
        const { change } = value as { change?: Partial<Settings> }
        try {
          if (change) {
            const saved = normalize(await ctx.storage.get("settings"))
            await ctx.storage.set("settings", { ...normalize({ ...saved, ...change, models: { ...saved.models, ...change.models }, coding: { ...saved.coding, ...change.coding } }) } as never)
          }
          await load()
          return { settings: { ...settings } }
        } catch (error) { return request.error("operation_failed", error instanceof Error ? error.message : "Failed", {}) }
      },
    })
  },
})
