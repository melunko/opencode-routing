import plugin from "@opencode/plugin"
import ui from "@opencode/ui"
import { together } from "./together"
import { available, choices, find, least, price, readTokens, roles, usable, type Choice, type Model, type Role, type Settings } from "./shared"

type Change = Partial<Omit<Settings, "models" | "coding">> & { models?: Partial<Record<Role, Choice | null>>; coding?: Partial<Settings["coding"]> }

export default plugin.defineWindow((ctx) => {
  const { Server, Sessions, Models, Composer, Layout, Dialog, Toast, I18n, Theme } = ctx.services
  const t = (key: string, args?: Record<string, unknown>) => I18n.T(key, args)
  const changed = ctx.CreateSignal<[]>()
  let settings: Settings | undefined
  let models: Model[] = []
  let opened = false

  const guard = (run: () => unknown) => () => {
    task.spawn(async () => { try { await run() } catch (error) { Toast.Error(t("title"), error instanceof Error && error.message ? error.message : t("failed")) } })
  }
  const place = () => { const directory = Sessions.Routed()?.directory || Composer.Directory(); return directory ? { directory } : {} }
  async function sync(change?: Change): Promise<void> {
    const answer = await Server.RpcAsync("opencode-routing", "settings", change ? { change } : {}, place())
    if (!answer.ok) throw new Error(answer.status === 404 ? t("noServer") : answer.json?.message ?? answer.error ?? t("failed"))
    settings = answer.json.output.settings as Settings
    const language = I18n.Locale().id === "pl" ? "pl" : "en"
    if (settings.language !== language) return sync({ language }) // for the one text the server writes
    changed.Fire()
  }
  async function loadModels() {
    const { directory } = place()
    const answer = await Server.RequestAsync("GET", `/api/model${directory ? `?location%5Bdirectory%5D=${Server.EncodeUri(directory)}` : ""}`, undefined, place())
    if (!answer.ok) throw new Error(answer.error ?? t("failed"))
    models = answer.json.data as Model[]
    changed.Fire()
  }
  const version = (extra: unknown = "") => `${changed.Version()}:${I18n.Locale().id}:${Theme.Current().id}:${extra}`
  const count = (tokens: number) => t("tokens", { count: I18n.Number(Math.round(tokens / 1000)) })

  // When the conversation is summarised
  const setMemory = (memory: number) => sync({ coding: { memory } })
  async function ownMemory() {
    const text = await Dialog.PromptAsync({ title: t("memoryPick"), body: t("memoryAsk", { least: least / 1000 }), placeholder: "120", ...(settings?.coding.memory ? { initial: String(settings.coding.memory / 1000) } : {}) })
    if (text === null || text === undefined) return
    const tokens = readTokens(text)
    if (!tokens) return void Toast.Info(t("memoryPick"), t("memoryWrong", { least: least / 1000 }))
    await setMemory(tokens)
  }
  /** Where OpenCode summarises this conversation now, and how full it is. The model's own window may end earlier than the chosen number. */
  function fill(sessionId: string) {
    const session = Sessions.Get(sessionId), usage = session?.usage
    const used = usage ? usage.input + usage.output + usage.reasoning + usage.cacheRead + usage.cacheWrite : 0
    const window = session?.usageProviderId && session.usageModelId ? Models.Get(session.usageProviderId, session.usageModelId).contextLimit ?? 0 : 0
    const chosen = settings?.coding.on ? settings.coding.memory : 0
    const own = window ? Math.max(0, Math.min(Math.floor(window * 0.85), window - 16_000)) : 0
    return { used, chosen, limit: chosen && (!own || chosen <= own + 1000) ? chosen : own, short: !!chosen && !!own && own + 1000 < chosen }
  }
  /** The conversation on screen before Settings opened. */
  let recent = ""
  ctx.AddSlot({ id: "memory", at: "session.panel.end", render: (view, props) => {
    const id = props.sessionId
    if (!id || !settings || Layout.PanelState("context:main", id) !== "visible") return null
    const { limit } = fill(id), session = Sessions.Get(id)
    return view.Memo("memory", version(`${session?.version}:${limit}`), () => ui.button({
      key: "routing-memory", text: limit ? t("memoryAt", { count: I18n.Number(Math.round(limit / 1000)) }) : t("memory"), size: "small", variant: "ghost-muted", help: t("memoryChange"),
      onPress: view.Handler(() => { recent = id; open("memory") }),
    }))
  } })
  const chip = (view: View, text: string, selected: boolean, run: () => unknown) =>
    ui.button({ key: `routing-chip-${text}`, text, size: "normal", variant: selected ? "contrast" : "neutral", pressed: selected, onPress: view.Handler(guard(run)) })
  function memory(view: View) {
    const { coding } = settings!, { used, limit, chosen, short } = fill(Sessions.Routed()?.id ?? recent)
    if (!coding.on) return ui.settingsList({ title: t("groupMemory") }, [ui.settingsRow({ id: "memory", title: t("memory"), description: t("memoryCoding") }, chip(view, t("codingTurnOn"), false, () => sync({ coding: { on: true } })))])
    const full = !!limit && used > limit
    return ui.settingsList({ title: t("groupMemory") }, [
      ui.settingsRow({ id: "memory", title: t("memory"), description: `${t("memoryHelp")} ${t("memoryAll")}` }, ui.text(coding.memory ? count(coding.memory) : t("memoryOff"), { size: 13, weight: "medium", color: "text-strong" })),
      ui.col({ w: "full", py: 14, gap: 14 }, [
        ui.row({ w: "full", gap: 6, wrap: true }, [
          ...choices.map(tokens => chip(view, t("thousand", { count: tokens / 1000 }), coding.memory === tokens, () => setMemory(tokens))),
          chip(view, coding.memory && !choices.includes(coding.memory) ? t("memoryOwnIs", { count: I18n.Number(coding.memory / 1000) }) : t("memoryOwn"), !!coding.memory && !choices.includes(coding.memory), ownMemory),
          chip(view, t("memoryOff"), !coding.memory, () => setMemory(0)),
        ]),
        ...limit && used ? [ui.col({ w: "full", gap: 6 }, [
          ui.progressBar({ value: Math.min(used, limit), max: limit, height: 6, ...(used / limit >= 0.85 ? { tone: "warning" as const } : {}) }),
          ui.text([t("memoryUsed", { used: I18n.Number(Math.round(used / 1000)), limit: I18n.Number(Math.round(limit / 1000)) }), chosen && short ? t("memoryShort", { count: I18n.Number(Math.round(limit / 1000)) }) : full ? t("memoryNow") : ""].filter(Boolean).join(". "), { size: 12, lineHeight: 17, tabular: true, wrap: true, color: short || full ? "status-warning" : "text-weak" }),
        ])] : [],
      ]),
    ])
  }

  // Settings
  const label = (choice: Choice) => { const model = models.find(item => item.providerID === choice.providerID && item.id === choice.id); return `${model?.name ?? choice.id}${choice.variant ? ` · ${choice.variant}` : ""}` }
  async function pickModel(role: Role) {
    if (!models.length) await loadModels()
    const chosen = settings?.models[role], key = (choice: { providerID: string; id: string }) => `${choice.providerID}/${choice.id}`
    // Read once: there can be a thousand models, and every reading copies them all.
    const names = new Map(Models.List().map(model => [model.providerId, model.providerName ?? model.providerId]))
    const provider = (id: string) => names.get(id) ?? id
    const list = models.filter(usable)
    const sorted = [...list].sort((one, two) => provider(one.providerID).localeCompare(provider(two.providerID)) || two.time.released - one.time.released)
    const answer = await Dialog.SelectAsync({ title: t("pick", { role: t(role) }), body: t(`${role}Help`), ...(chosen ? { value: key(chosen) } : {}), placeholder: t("search"), options: [
      { value: "", label: t("none"), description: t("noneHint") },
      ...sorted.map(model => ({ value: key(model), label: model.name, group: provider(model.providerID), description: [model.id, price(model, amount => I18n.Number(amount, { style: "currency" }))].filter(Boolean).join(" · ") })),
    ] })
    if (answer === null || answer === undefined) return
    const model = list.find(item => key(item) === answer)
    if (!model) return sync({ models: { [role]: null } })
    const efforts = model.variants.map(variant => variant.id).filter(id => id !== "default")
    let variant = ""
    if (efforts.length) {
      const effort = await Dialog.SelectAsync({ title: t("effort", { model: model.name }), value: chosen && key(chosen) === answer ? chosen.variant ?? "" : "", options: [{ value: "", label: t("standard"), description: t("standardHint") }, ...efforts.map(id => ({ value: id, label: id }))] })
      if (effort === null || effort === undefined) return
      variant = effort
    }
    await sync({ models: { [role]: { providerID: model.providerID, id: model.id, ...(variant ? { variant } : {}) } } })
  }
  // A model by its technical name. The app's own list cannot be changed, and it finds nothing for "maker/model:nitro".
  const findModel = guard(async () => {
    const answer = loadModels()
    answer.catch(() => {}) // awaited below, after the name is typed
    // Read once: there can be a thousand models, and every reading copies them all.
    const names = new Map(Models.List().map(model => [model.providerId, model.providerName ?? model.providerId])), provider = (id: string) => names.get(id) ?? id
    for (let text = "", body = t("finderHint"); ;) {
      const typed = await Dialog.PromptAsync({ title: t("finder"), body, placeholder: "deepseek/deepseek-v4.1-flash:nitro", initial: text })
      if (!typed?.trim()) return
      await answer
      const { groups, dropped } = find(typed, models.filter(usable), provider), all = groups.flatMap(group => group.models), key = (model: Model) => `${model.providerID}/${model.id}`
      const missing = dropped ? t("finderDropped", { ending: dropped }) : ""
      text = typed
      if (!all.length) { body = t("finderNone"); continue }
      let model: Model | undefined = all[0]
      if (all.length > 1) {
        const picked = await Dialog.SelectAsync({ title: groups.length > 1 ? t("finder") : groups[0]!.name, body: missing || t("finderPick"), placeholder: t("search"), options: groups.flatMap(group => group.models.map(item => ({
          value: key(item), label: provider(item.providerID), description: [item.id, price(item, amount => I18n.Number(amount, { style: "currency" }))].filter(Boolean).join(" · "), ...(groups.length > 1 ? { group: group.name } : {}),
        }))) })
        model = all.find(item => key(item) === picked)
        if (!model) return
      } else if (missing) Toast.Info(`${provider(model!.providerID)} / ${model!.name}`, missing)
      return Composer.SetModel(model!.providerID, model!.id)
    }
  })
  ctx.AddCommand({ id: "finder", title: t("finder"), slash: { name: "find-model" }, run: findModel })
  ctx.AddSlot({ id: "finder", at: "composer.toolbar", order: 0, render: view => view.Memo("finder", version(), () => settings?.finder
    ? ui.row({}, [ui.iconButton({ key: "routing-finder", icon: "magnifying-glass", variant: "ghost-muted", size: "normal", label: t("finder"), help: t("finder"), onPress: view.Handler(findModel) })]) : null) })
  const short = (text: string) => text.length > 30 ? `${text.slice(0, 29).trim()}…` : text // a button does not shorten its own text
  const entries = () => ["memory", "finder", "coding", "rules", "lean", "errors", "finish", "on", ...roles, "delegate", "askHeavy"].map(id => ({ id, title: t(id) }))
  const page = together(ctx, { id: "routing", name: () => t("title"), hint: () => t("pageHint"), icon: "routing:helpers", order: 3, entries, render: view => {
    if (!opened) { opened = true; guard(async () => { await sync(); await loadModels() })() }
    return view.Memo("page", version(), () => {
      if (!settings) return ui.row({ w: "full", pad: 24, center: true }, [ui.loader({ size: 16 })])
      const { coding, on, delegate, askHeavy, finder } = settings
      const line = (id: string, description: string, control: UiNode) => ui.settingsRow({ id, title: t(id), description }, control)
      const flip = (id: string, checked: boolean, change: (checked: boolean) => Change) => ui.switch({ key: `routing-${id}`, label: t(id), checked, onChange: view.Handler(event => guard(() => sync(change(event.checked === true)))()) })
      const select = (id: string, value: string, options: { value: string; label: string }[], run: (value: string) => unknown) => ui.select({ key: `routing-${id}`, value, options, onChange: view.Handler(event => guard(() => run(event.value ?? ""))()) })
      return ui.col({ w: "full", gap: 24 }, [
        memory(view),
        ui.settingsList({ title: t("groupFinder") }, [line("finder", t("finderHelp"), flip("finder", finder, finder => ({ finder })))]),
        ui.settingsList({ title: t("coding") }, [
          line("coding", t("codingOnHelp"), flip("coding", coding.on, on => ({ coding: { on } }))),
          ...coding.on ? [
            ...(["rules", "lean", "errors", "finish"] as const).map(part => line(part, t(`${part}Help`), flip(part, coding[part], value => ({ coding: { [part]: value } })))),
          ] : [],
        ]),
        ui.settingsList({ title: t("helpers") }, [
          line("on", t("onHelp"), flip("on", on, on => ({ on }))),
          ...on ? [
            ...roles.map(role => { const choice = settings!.models[role]; const gone = !!choice && models.length > 0 && !available(choice, models); return line(role, gone ? t("gone") : t(`${role}Help`), ui.button({ key: `routing-pick-${role}`, text: choice ? short(label(choice)) : t("choose"), size: "small", variant: gone ? "danger" : "neutral", maxW: 260, onPress: view.Handler(guard(() => pickModel(role))) })) }),
            line("delegate", t(`${delegate}Help`), select("delegate", delegate, (["asked", "worth", "often"] as const).map(value => ({ value, label: t(value) })), value => sync({ delegate: value as Settings["delegate"] }))),
            line("askHeavy", t("askHeavyHelp"), flip("askHeavy", askHeavy, askHeavy => ({ askHeavy }))),
          ] : [],
        ]),
      ])
    })
  } })
  function open(target?: string) { opened = false; page(target) } // another window may have changed something
  ctx.AddCommand({ id: "open", title: t("title"), keywords: "routing helpers", slash: { name: "routing" }, run: () => open() })
  ctx.AddCommand({ id: "coding", title: t("coding"), slash: { name: "coding" }, run: () => open("coding") })

  const refresh = () => { void sync().catch(() => {}) } // the button then stays away; the settings page says why
  I18n.Changed.Connect(() => { changed.Fire(); refresh() })
  Models.Changed.Connect(() => changed.Fire())
  Server.Connected.Connect(up => { if (up) refresh() })
  Sessions.RoutedChanged.Connect(refresh)
  refresh()
})
