/** A stand-in for the parts of OpenCode that the server half talks to. */
export async function start(plugin: { setup: (context: never) => unknown }, saved: object = {}, sessions: Record<string, object> = {}, directory = process.cwd()) {
  let stored: unknown = saved
  let transform: (editor: any) => void = () => {}
  const hooks = new Map<string, (event: any) => unknown>()
  const hook = (domain: string) => async (name: string, run: (event: any) => unknown) => { const before = hooks.get(`${domain}.${name}`); hooks.set(`${domain}.${name}`, before ? async event => { await before(event); await run(event) } : run) }
  let rpc: any
  const sent: { sessionID: string; text: string; description?: string }[] = []
  let tools: string[] = [], models: any[] = [], changeTools: (editor: any) => void = () => {}, changeModels: (editor: any) => void = () => {}
  const reloadTools = async () => { tools = ["read", "generate_image", "generate_video"]; changeTools({ remove: (id: string) => { tools = tools.filter(tool => tool !== id) } }) }
  const reloadModels = async () => {
    models = [{ providerID: "a", id: "huge", limit: { context: 1_000_000, input: 900_000, output: 64_000 } }, { providerID: "a", id: "small", limit: { context: 128_000, output: 8_000 } }]
    changeModels({ list: () => models, update: (_provider: string, id: string, change: (model: any) => void) => change(models.find(model => model.id === id)) })
  }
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
    session: { hook: hook("session"), synthetic: async (message: typeof sent[number]) => { sent.push(message) }, get: async ({ sessionID }: { sessionID: string }) => { if (!sessions[sessionID]) throw new Error("Session not found"); return sessions[sessionID] } },
    permission: { hook: hook("permission") }, tool: { hook: hook("tool"), transform: async (run: typeof changeTools) => { changeTools = run; await reloadTools() }, reload: reloadTools },
    model: { transform: async (run: typeof changeModels) => { changeModels = run; await reloadModels() }, reload: reloadModels },
    location: { directory },
    rpc: { register: async (_definition: unknown, methods: unknown) => { rpc = methods } },
  } as never)
  /** Calls a hook, for example fire("session.context", { … }), and returns the event it may have changed. */
  const fire = async <Event,>(name: string, event: Event) => { await hooks.get(name)!(event); return event }
  /** Changes the saved settings behind the plugin's back, as another open folder does. */
  return { fire, rpc, sent, tools: () => tools, limit: (id: string) => models.find(model => model.id === id).limit, agent: (id: string) => agents.get(id), change: (value: object) => { stored = { ...stored as object, ...value } } }
}
