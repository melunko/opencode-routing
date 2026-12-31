import type { AgentEditor } from "@opencode/plugin/promise/agent"
import { descriptions, instructions, systems } from "./prompts.ts"
import { active, type Settings } from "./settings.ts"

/** OpenCode's own helpers do the same jobs, but on the model of the main session. */
const builtin = { explore: "scout", general: "worker" } as const
const writes = (role: string) => role === "worker" || role === "heavy"
/**
 * All that a helper that only reads may do. A list of what is allowed, because every MCP server adds actions of its own.
 * `execute` is how OpenCode opens web pages since 2.7; whatever its script calls is judged again, one by one.
 */
const reading = ["read", "grep", "glob", "execute", "webfetch", "websearch", "external_directory", "skill"]
const onlyReads = (agent: string) => `The ${agent} of the Routing mod can only read.`
/** Why a call must not run. Some tools of OpenCode, such as those that change automations, never ask for permission, so the limits below would not see them. */
export const refusal = (settings: Settings, { agent, tool }: { agent: string; tool: string }): string | undefined =>
  (active(settings) as readonly string[]).includes(agent) && !writes(agent) && ![...reading, "fetch", "search"].includes(tool) ? onlyReads(agent) : undefined

/** Adds the roles as agents. The user's configuration is applied after this and may change their prompts and permissions. */
export function addAgents(editor: AgentEditor, settings: Settings): void {
  for (const role of active(settings)) {
    // Copied, because a new agent may do everything, while these carry OpenCode's limits.
    const base = editor.get(writes(role) ? "general" : "explore") ?? editor.get("build")
    editor.update(role, agent => {
      agent.name = (role[0]!.toUpperCase() + role.slice(1)) as typeof agent.name
      agent.mode = "subagent"
      agent.description = descriptions[role]
      agent.system = systems[role]
      agent.instructions = instructions[role]
      agent.model = { ...settings.models[role]! } as typeof agent.model
      // Small models can search in circles. After this many steps OpenCode takes the tools away and asks for the answer.
      if (!writes(role)) agent.steps = 40 as typeof agent.steps
      agent.permissions = [...structuredClone(base?.permissions ?? []), ...["question", "subagent", ...(writes(role) ? [] : ["edit", "shell"])].map(action => ({ action, resource: "*", effect: "deny" as const }))]
    })
  }
  for (const [id, role] of Object.entries(builtin)) if (active(settings).includes(role) && editor.get(id)) editor.update(id, agent => {
    // Hidden from the main session, but old conversations and commands can still call it by name.
    agent.hidden = true
    agent.model = { ...settings.models[role]! } as typeof agent.model
  })
  // Plan mode promises that nothing changes, but a helper started from it has its own permissions.
  if (editor.get("plan")) editor.update("plan", agent => { for (const role of active(settings)) if (writes(role)) agent.permissions.push({ action: "subagent", resource: role, effect: "deny" }) })
}

/**
 * The same limits once more, for every single call: rules in the user's configuration are read after the ones above, so
 * "allow everything" there would lift them. Returns what to change about a call that is allowed so far.
 */
export function limit(settings: Settings, call: { agent?: string; action: string; resources: readonly string[]; metadata?: { readonly [key: string]: unknown } }): { effect: "deny" | "ask"; message?: string } | undefined {
  const available: readonly string[] = active(settings)
  const starts = call.action === "subagent" ? call.resources.filter(id => available.includes(id)) : []
  if (available.includes(call.agent!)) {
    if (call.action === "subagent") return { effect: "deny", message: "Helpers of the Routing mod cannot start others." }
    const sends = call.action === "webfetch" && !/^(GET|HEAD)$/i.test(String(call.metadata?.method ?? "GET"))
    if (!writes(call.agent!) && (sends || !reading.includes(call.action))) return { effect: "deny", message: onlyReads(call.agent!) }
  }
  if (call.agent === "plan" && starts.some(writes)) return { effect: "deny", message: "Plan mode changes nothing, so it cannot start a helper that writes." }
  if (settings.askHeavy && starts.includes("heavy")) return { effect: "ask" }
}
