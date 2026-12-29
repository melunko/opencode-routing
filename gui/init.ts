import plugin from "@opencode/plugin"
import ui from "@opencode/ui"
import { available, choices, least, price, readTokens, roles, usable, type Choice, type Model, type Role, type Settings } from "./shared"

type Change = Partial<Omit<Settings, "models" | "coding">> & { models?: Partial<Record<Role, Choice | null>>; coding?: Partial<Settings["coding"]> }

export default plugin.defineWindow((ctx) => {
  const { Server, Sessions, Models, Composer, Layout, Dialog, Popover, Toast, I18n, Theme } = ctx.services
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
  ctx.AddSlot({ id: "memory", at: "session.panel.end", render: (view, props) => {
    const id = props.sessionId
    if (!id || !settings || Layout.PanelState("context:main", id) !== "visible") return null
    const { limit } = fill(id), session = Sessions.Get(id)
    return view.Memo("memory", version(`${session?.version}:${limit}`), () => ui.row({}, [ui.button({ // the host replaces the key of a slot's root, and the popover needs this one
      key: "routing-memory", text: limit ? t("memoryAt", { count: I18n.Number(Math.round(limit / 1000)) }) : t("memoryPick"), size: "small", variant: "ghost-muted", menuTrigger: true, help: t("memoryPick"),
      onPress: view.Handler(() => { Popover.Toggle({ id: "memory", anchorKey: "routing-memory", align: "end", data: { sessionId: id } }) }),
    })]))
  } })
  const chip = (view: View, text: string, selected: boolean, run: () => unknown) =>
    ui.button({ key: `routing-chip-${text}`, text, size: "small", variant: selected ? "contrast" : "neutral", onPress: view.Handler(guard(run)) })
  ctx.AddPopover({ id: "memory", title: t("memoryPick"), width: 340, render: (view, props) => {
    const id = String(props.data?.sessionId ?? ""), session = Sessions.Get(id)
    if (!settings) return null
    const { coding } = settings, { used, limit, chosen, short } = fill(id)
    return view.Memo("popover", version(`${session?.version}:${limit}`), () => ui.col({ w: 340, pad: 14, gap: 12, radius: 8, fill: "surface-1", shadow: "floating", role: "group", label: t("memoryPick") }, [
      ui.text(t("memoryPick"), { size: 13, weight: "medium", color: "text-strong" }),
      ...limit ? [ui.col({ w: "full", gap: 6 }, [
        ui.progressBar({ value: Math.min(used, limit), max: limit, height: 6, ...(used / limit >= 0.85 ? { tone: "warning" as const } : {}) }),
        ui.text(t("memoryUsed", { used: I18n.Number(Math.round(used / 1000)), limit: I18n.Number(Math.round(limit / 1000)) }), { size: 12, tabular: true, color: "text-weak" }),
      ])] : [],
      ...coding.on ? [
        ui.row({ w: "full", gap: 6, wrap: true }, [
          ...choices.map(tokens => chip(view, String(tokens / 1000), chosen === tokens, () => setMemory(tokens))),
          chip(view, chosen && !choices.includes(chosen) ? t("memoryOwnIs", { count: I18n.Number(chosen / 1000) }) : t("memoryOwn"), !!chosen && !choices.includes(chosen), ownMemory),
          chip(view, t("memoryOff"), !chosen, () => setMemory(0)),
        ]),
        ui.text([short ? t("memoryShort", { count: I18n.Number(Math.round(limit / 1000)) }) : used > limit && limit ? t("memoryNow") : t("memoryHelp"), t("memoryAll")].join(" "), { size: 12, lineHeight: 17, color: short || used > limit && limit ? "status-warning" : "text-weaker", wrap: true }),
      ] : [ui.text(t("memoryCoding"), { size: 12, lineHeight: 17, color: "text-weak", wrap: true }), ui.row({}, [chip(view, t("codingTurnOn"), true, () => sync({ coding: { on: true } }))])],
    ]))
  } })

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
  const short = (text: string) => text.length > 30 ? `${text.slice(0, 29).trim()}…` : text // a button does not shorten its own text
  const entries = ["memory", "coding", "rules", "lean", "errors", "finish", "on", ...roles, "delegate", "askHeavy"].map(id => ({ id, title: t(id) }))
  ctx.AddSettingsPage({ id: "main", title: t("title"), description: t("pageHint"), icon: "routing:helpers", entries, render: view => {
    if (!opened) { opened = true; guard(async () => { await sync(); await loadModels() })() }
    return view.Memo("page", version(), () => {
      if (!settings) return ui.row({ w: "full", pad: 24, center: true }, [ui.loader({ size: 16 })])
      const { coding, on, delegate, askHeavy } = settings
      const line = (id: string, description: string, control: UiNode) => ui.settingsRow({ id, title: t(id), description }, control)
      const flip = (id: string, checked: boolean, change: (checked: boolean) => Change) => ui.switch({ key: `routing-${id}`, label: t(id), checked, onChange: view.Handler(event => guard(() => sync(change(event.checked === true)))()) })
      const select = (id: string, value: string, options: { value: string; label: string }[], run: (value: string) => unknown) => ui.select({ key: `routing-${id}`, value, options, onChange: view.Handler(event => guard(() => run(event.value ?? ""))()) })
      const sizes = [...new Set([...choices, ...coding.memory ? [coding.memory] : []])].sort((one, two) => one - two)
      return ui.col({ w: "full", gap: 24 }, [
        ui.settingsList({ title: t("coding") }, [
          line("coding", t("codingOnHelp"), flip("coding", coding.on, on => ({ coding: { on } }))),
          ...coding.on ? [
            line("memory", t("memoryHelp"), select("memory-size", String(coding.memory), [...sizes.map(size => ({ value: String(size), label: count(size) })), { value: "own", label: t("memoryOwn") }, { value: "0", label: t("memoryOff") }], value => value === "own" ? ownMemory() : setMemory(Number(value)))),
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
  const open = () => { opened = false; Layout.OpenSettings("main") } // another window may have changed something
  ctx.AddCommand({ id: "open", title: t("title"), keywords: "routing helpers", slash: { name: "routing" }, run: open })
  ctx.AddCommand({ id: "coding", title: t("coding"), slash: { name: "coding" }, run: open })

  const refresh = () => { void sync().catch(() => {}) } // the button then stays away; the settings page says why
  I18n.Changed.Connect(() => { changed.Fire(); refresh() })
  Models.Changed.Connect(() => changed.Fire())
  Server.Connected.Connect(up => { if (up) refresh() })
  Sessions.RoutedChanged.Connect(refresh)
  refresh()
})
