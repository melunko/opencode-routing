/** A stand-in for the parts of OpenCode that the server half talks to. */
export async function start(plugin: { setup: (context: never) => unknown }, saved: object = {}, sessions: Record<string, object> = {}, directory = process.cwd()) {
  let stored: unknown = saved
  let transform: (editor: any) => void = () => {}
  const hooks = new Map<string, (event: any) => unknown>()
  const hook = (domain: string) => async (name: string, run: (event: any) => unknown) => { const before = hooks.get(`${domain}.${name}`); hooks.set(`${domain}.${name}`, before ? async event => { await before(event); await run(event) } : run) }
  let rpc: any
  const sent: { sessionID: string; text: string; description?: string }[] = []
  /** The conversation as it is stored. */
  const context: object[] = []
  let tools: string[] = [], models: any[] = [], changeTools: (editor: any) => void = () => {}, changeModels: (editor: any) => void = () => {}, changeSkills: (editor: any) => void = () => {}
  let skills: any[] = []
  /** Descriptions the plugin gave to groups of tools. */
  const namespaces = new Map<string, string>()
  const server = ["open_file", "xrefs"].map(name => ({ id: `ghidra_mcp_${name}`, name, options: { namespace: "ghidra_mcp", codemode: true as unknown } })), large = Array.from({ length: 90 }, (_, index) => ({ id: `big_${index}`, name: `${index}`, options: { namespace: "big", codemode: true as unknown } }))
  const reloadTools = async () => {
    tools = ["read", "generate_image", "generate_video"]; namespaces.clear()
    changeTools({ remove: (id: string) => { tools = tools.filter(tool => tool !== id) }, update: (id: string, change: (tool: any) => void) => change([...server, ...large].find(tool => tool.id === id)), list: () => [{ name: "read", options: { codemode: false } }, { name: "tabs", options: { namespace: "browser" } }, ...large, ...server], namespace: ({ name, description }: { name: string; description: string }) => { namespaces.set(name, description) } })
  }
  const reloadSkills = async () => {
    skills = [{ id: "mine", path: "C:\\Users\\me\\.claude\\skills\\mine\\SKILL.md" }, { id: "chrome", path: "C:\\Users\\me\\.claude\\skills\\synced\\1\\chrome\\SKILL.md" }]
    changeSkills({ list: () => skills, update: (id: string, change: (skill: any) => void) => change(skills.find(skill => skill.id === id)) })
  }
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
    session: { hook: hook("session"), synthetic: async (message: typeof sent[number]) => { sent.push(message) }, context: async () => context, get: async ({ sessionID }: { sessionID: string }) => { if (!sessions[sessionID]) throw new Error("Session not found"); return sessions[sessionID] } },
    permission: { hook: hook("permission") }, tool: { hook: hook("tool"), transform: async (run: typeof changeTools) => { changeTools = run; await reloadTools() }, reload: reloadTools },
    model: { transform: async (run: typeof changeModels) => { changeModels = run; await reloadModels() }, reload: reloadModels, list: async () => ({ data: [{ providerID: "a", id: "sees", capabilities: { input: ["text", "image"] } }, { providerID: "a", id: "blind", capabilities: { input: ["text"] } }] }) },
    mcp: { transform: async (run: (editor: any) => void) => run({ list: () => [["ghidra-mcp", {}], ["big", {}]] }) },
    skill: { transform: async (run: typeof changeSkills) => { changeSkills = run; await reloadSkills() }, reload: reloadSkills },
    shell: { hook: hook("shell") },
    location: { directory },
    rpc: { register: async (_definition: unknown, methods: unknown) => { rpc = methods } },
  } as never)
  /** Calls a hook, for example fire("session.context", { … }), and returns the event it may have changed. */
  const fire = async <Event,>(name: string, event: Event) => { await hooks.get(name)!(event); return event }
  /** Changes the saved settings behind the plugin's back, as another open folder does. */
  return { fire, rpc, sent, context, tools: () => tools, skills: () => skills, namespaces, pinned: () => [...server, ...large].filter(tool => typeof tool.options.codemode === "object").map(tool => tool.id), limit: (id: string) => models.find(model => model.id === id).limit, agent: (id: string) => agents.get(id), change: (value: object) => { stored = { ...stored as object, ...value } } }
}
