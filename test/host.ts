/** A stand-in for the parts of OpenCode that the server half talks to. */
export async function start(plugin: { setup: (context: never) => unknown }, saved: object = {}, sessions: Record<string, object> = {}) {
  let stored: unknown = saved
  let transform: (editor: any) => void = () => {}
  const hooks = new Map<string, (event: any) => unknown>()
  const hook = (domain: string) => async (name: string, run: (event: any) => unknown) => { hooks.set(`${domain}.${name}`, run) }
  let rpc: any
  let agents = new Map<string, any>()
  const rule = (action: string, effect: string, resource = "*") => ({ action, resource, effect })
  /** What OpenCode 2.6 sets up itself, replayed before the plugin on every reload. */
  const reload = async () => {
    agents = new Map(Object.entries({
      build: { mode: "primary", permissions: [rule("*", "allow")] }, plan: { mode: "primary", permissions: [rule("*", "allow"), rule("edit", "deny")] },
      general: { mode: "subagent", permissions: [rule("*", "allow"), rule("read", "ask", "*.env"), rule("question", "deny")] }, explore: { mode: "subagent", permissions: [rule("*", "deny"), rule("shell", "allow"), rule("read", "allow")] },
    }).map(([id, agent]) => [id, { id, hidden: false, ...agent }]))
    transform({
      list: () => [...agents.values()], get: (id: string) => agents.get(id),
      update: (id: string, change: (agent: any) => void) => { const agent = agents.get(id) ?? { id, mode: "primary", hidden: false, permissions: [rule("*", "allow")] }; agents.set(id, agent); change(agent) },
    })
  }
  await plugin.setup({
    storage: { get: async () => stored, set: async (_key: string, value: unknown) => { stored = value } },
    agent: { transform: async (run: typeof transform) => { transform = run; await reload() }, reload },
    session: { hook: hook("session"), get: async ({ sessionID }: { sessionID: string }) => { if (!sessions[sessionID]) throw new Error("Session not found"); return sessions[sessionID] } },
    permission: { hook: hook("permission") }, tool: { hook: hook("tool") },
    rpc: { register: async (_definition: unknown, methods: unknown) => { rpc = methods } },
  } as never)
  /** Calls a hook, for example fire("session.context", { … }), and returns the event it may have changed. */
  const fire = async <Event,>(name: string, event: Event) => { await hooks.get(name)!(event); return event }
  /** Changes the saved settings behind the plugin's back, as another open folder does. */
  return { fire, rpc, agent: (id: string) => agents.get(id), change: (value: object) => { stored = { ...stored as object, ...value } } }
}
