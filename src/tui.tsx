import { Plugin } from "@opencode/plugin/tui"
import type { DialogSelectOption } from "@opencode/plugin/tui/context"
import { createSignal, Show } from "solid-js"
import { locale, translator, type Key } from "./i18n.ts"
import { RoutingMap, Working, type Helper, type Row } from "./map.tsx"
import { available, find, label, matches, price, spent, usable, type Model } from "./models.ts"
import { ModRPC } from "./rpc.ts"
import { active, defaults, leastMemory, normalize, parts, readTokens, roles, type Choice, type Coding, type Role, type Settings } from "./settings.ts"

type Change = Partial<Omit<Settings, "models" | "coding">> & { models?: Partial<Record<Role, Choice | null>>; coding?: Partial<Coding> }
export default Plugin.define({
  id: "opencode-routing.tui",
  async setup(ctx) {
    const location = () => ctx.location ?? ctx.data.location.default()
    const rpc = ctx.client.rpc(ModRPC)
    const [settings, setSettings] = createSignal<Settings>(defaults)
    const sync = async (change?: Change) => { setSettings(normalize((await rpc.settings(change ? { change } : {}, { location: location() }) as { settings: unknown }).settings)) }
    const loaded = sync()
    const t = (key: Key, values?: Record<string, string>) => translator(locale(settings().ui))(key, values)
    const notify = (message: string, variant: "info" | "warning" | "error") => ctx.ui.toast.show({ title: t("title"), message, variant, duration: 6000 })
    // Errors from the server are plain objects, not instances of Error.
    const guard = (run: () => unknown) => () => { void Promise.resolve().then(run).catch(error => notify(`${t("failed")}${error?.message ? `: ${error.message}` : ""}`, "error")) }
    guard(() => loaded)()
    const working = await loaded.then(() => true, () => false) // a failure is shown above; the defaults keep the menu usable

    const models = () => (ctx.data.location.model.list(location()) ?? []) as readonly Model[]
    const provider = (id: string) => ctx.data.location.provider.list(location())?.find(item => item.id === id)?.name ?? id
    const session = () => { const route = ctx.ui.router.current(); return route.type === "session" ? ctx.data.session.root(route.sessionID) : undefined }
    /** The model of the conversation itself, also while one of its helpers is on the screen. */
    const main = (): Choice | undefined => {
      const route = ctx.ui.router.current(), root = session(), shown = ctx.ui.model.current()
      if (root && route.type === "session" && route.sessionID !== root) return ctx.data.session.get(root)?.model
      return shown && { providerID: shown.providerID, id: shown.modelID, ...(shown.variant ? { variant: shown.variant } : {}) }
    }
    const helpers = (sessionID: string) => ctx.data.session.list().filter(child => child.parentID === sessionID && roles.includes(child.agent as Role))

    // The model list
    async function choose<Value>(title: string, placeholder: string, options: DialogSelectOption<Value>[], current: Value | undefined, search?: (query: string, options: readonly DialogSelectOption<Value>[]) => readonly DialogSelectOption<Value>[]) {
      const answer = ctx.ui.dialog.select({ title, options, current, placeholder, ...(search ? { search } : {}) })
      ctx.ui.dialog.set({ size: "large", centered: true }) // opening a dialog resets its size, so this comes second
      return answer
    }
    async function pickModel(role: Role) {
      const chosen = settings().models[role]
      const key = (choice: Choice) => `${choice.providerID}/${choice.id}`
      const used = new Set([main(), ...Object.values(settings().models)].flatMap(choice => choice ? [key(choice)] : []))
      const list = models().filter(usable)
      const byKey = new Map(list.map(model => [key(model), model]))
      const option = (model: Model): DialogSelectOption<string> => ({ title: model.name, value: key(model), category: provider(model.providerID), ...(price(model) ? { description: price(model) } : {}) })
      // Models that already have a job come first: most people use two or three.
      const sorted = [...list].sort((one, two) => Number(used.has(key(two))) - Number(used.has(key(one))) || provider(one.providerID).localeCompare(provider(two.providerID)) || two.time.released - one.time.released)
      const none = { title: t("none"), value: "", description: t("noneHint") }
      const answer = await choose(`${t("pick", { role: t(role) })} · ${t("price")}`, t("search"), [
        none, ...sorted.map(option),
      ], chosen ? key(chosen) : undefined, (query, options) => {
        if (!query.trim()) return options
        return options.filter(item => { const model = byKey.get(item.value); return model && matches(query.trim(), model, provider(model.providerID)) })
      })
      if (answer === undefined) return
      const model = byKey.get(answer)
      if (!model) return sync({ models: { [role]: null } })
      const efforts = model.variants.map(variant => variant.id).filter(id => id !== "default")
      let variant: string | undefined
      if (efforts.length) {
        const effort = await choose(t("effort", { model: model.name }), t("filter"), [{ title: t("standard"), value: "", description: t("standardHint") }, ...efforts.map(id => ({ title: id, value: id }))], chosen && key(chosen) === answer ? chosen.variant ?? "" : "")
        if (effort === undefined) return
        variant = effort || undefined
      }
      await sync({ models: { [role]: { providerID: model.providerID, id: model.id, ...(variant ? { variant } : {}) } } })
    }

    // The map
    const next = <Value,>(values: readonly Value[], value: Value) => values[(values.indexOf(value) + 1) % values.length]!
    function groups(): Row[][] {
      const { on, delegate, askHeavy, coding, ui } = settings(), working = parts.filter(part => coding[part]).length
      const root = session(), lead = main()
      const own = root ? spent(ctx.data.session.get(root)?.cost ?? 0) : ""
      const helper = (role: Role, index: number): Row => {
        const choice = settings().models[role], gone = !!choice && models().length > 0 && !available(choice, models())
        const mine = root ? helpers(root).filter(child => child.agent === role) : []
        return {
          key: role, branch: index === roles.length - 1 ? "└─ " : "├─ ", name: t(role), run: guard(async () => { try { await pickModel(role) } finally { open(role) } }),
          value: !choice ? t("choose") : gone ? t("missing", { model: label(choice, models()) }) : label(choice, models()), tone: gone ? "warning" : choice && on ? undefined : "muted",
          gist: t(`${role}Gist`), note: mine.length ? [`${mine.length}×`, spent(mine.reduce((sum, child) => sum + ctx.data.session.cost(child.id), 0))].filter(Boolean).join(" · ") : undefined,
          help: `${gone ? t("missingHelp") : t(`${role}Help`)}${choice ? "" : ` ${t("unset")}`}`,
        }
      }
      // Switched off, the helpers leave the screen too: a list of models nobody uses looks as if they still worked.
      return [
        [
          { key: "on", name: t("on"), value: t(on ? "switchedOn" : "off"), help: t("onHelp"), run: guard(() => sync({ on: !on })) },
          { key: "main", name: t("main"), value: lead ? label(lead, models()) : t("choose"), gist: t("mainGist"), note: own, help: t("mainHelp"), run: () => { ctx.ui.dialog.clear(); if (root) ctx.ui.router.navigate({ type: "session", sessionID: root }); setTimeout(() => ctx.keymap.dispatch("model.list"), 0) } },
          ...on ? roles.map(helper) : [],
        ],
        ...on ? [[
          { key: "delegate", name: t("delegate"), value: t(delegate), help: t(`${delegate}Help`), run: guard(() => sync({ delegate: next(["asked", "worth", "often"], delegate) })) },
          { key: "askHeavy", name: t("askHeavy"), value: t(askHeavy ? "yes" : "no"), help: t("askHeavyHelp"), run: guard(() => sync({ askHeavy: !askHeavy })) },
        ]] : [],
        [
          { key: "coding", name: t("coding"), value: !coding.on || !working ? t("codingOff") : working === parts.length ? t("allOn") : t("someOn", { count: String(working), all: String(parts.length) }), help: t("codingHelp"), run: guard(() => openCoding(true)) }, // opened during the click, the same click would close it again
          { key: "ui", name: t("ui"), value: ui === "auto" ? t("automatic") : ui === "en" ? "English" : "Polski", help: t("uiHelp"), run: guard(() => sync({ ui: next(["auto", "en", "pl"], ui) })) },
        ],
      ]
    }
    const tokens = (count: number) => t("tokens", { count: String(count / 1000) })
    async function pickMemory() {
      const { memory } = settings().coding, least = String(leastMemory / 1000)
      const sizes = [...new Set([60_000, 100_000, 170_000, 250_000, 400_000, ...memory ? [memory] : []])].sort((one, two) => one - two)
      const answer = await choose<number>(t("memoryPick"), t("filter"), [...sizes.map(size => ({ title: tokens(size), value: size })), { title: t("memoryOwn"), value: -1 }, { title: t("memoryOff"), value: 0, description: t("memoryOffHint") }], memory)
      if (answer === undefined) return
      if (answer >= 0) return sync({ coding: { memory: answer } })
      const text = await ctx.ui.dialog.prompt({ title: t("memoryAsk", { least }), placeholder: "120" })
      if (text === undefined) return
      const own = readTokens(text)
      if (!own) return notify(t("memoryWrong", { least }), "warning")
      await sync({ coding: { memory: own } })
    }
    /** The number is picked in a dialog of its own, which closes this one without leaving it. */
    let choosing = false
    const codingGroups = (fromMap: boolean): Row[][] => {
      const { coding } = settings()
      return [
        [{ key: "on", name: t("coding"), value: t(coding.on ? "allOn" : "codingOff"), help: t("codingOnHelp"), run: guard(() => sync({ coding: { on: !coding.on } })) }],
        ...coding.on ? [parts.map((part): Row => part === "memory"
          ? { key: part, name: t(part), value: coding.memory ? tokens(coding.memory) : t("no"), help: t("memoryHelp"), run: guard(async () => { choosing = true; try { await pickMemory() } finally { choosing = false; openCoding(fromMap, "memory") } }) }
          : { key: part, name: t(part), value: t(coding[part] ? "yes" : "no"), help: t(`${part}Help`), run: guard(() => sync({ coding: { [part]: !coding[part] } })) })] : [],
      ]
    }
    function openCoding(fromMap = false, first: string = settings().coding.on ? parts[0] : "on") {
      ctx.ui.dialog.show(() => <RoutingMap context={ctx} title={t("codingMap")} close={t("close")} keys={t("keys")} groups={codingGroups(fromMap)} first={first} />, fromMap ? () => { if (!choosing) setTimeout(() => open("coding"), 0) } : undefined)
      ctx.ui.dialog.set({ size: "large", centered: true })
    }
    // Enter right after /routing must not switch anything off, so the first row is not the one selected.
    function open(first = settings().on ? "main" : "on") {
      ctx.ui.dialog.show(() => <RoutingMap context={ctx} title={t("map")} close={t("close")} keys={t("keys")} groups={groups()} first={first} />)
      ctx.ui.dialog.set({ size: "large", centered: true })
    }

    if (working) void ctx.data.location.model.sync(location()).then(() => {
      if (!settings().on) return
      const gone = active(settings()).filter(role => !available(settings().models[role]!, models()))
      if (!active(settings()).length) notify(t("empty"), "info")
      else if (gone.length && models().length) notify(t("gone", { models: gone.map(role => `${t(role)} (${find(settings().models[role]!, models())?.name ?? settings().models[role]!.id})`).join(", ") }), "warning")
    }, () => {}) // offline: OpenCode reports that itself

    const busy = (sessionID: string): Helper[] => settings().on ? helpers(sessionID).filter(child => ctx.data.session.status(child.id) === "running").slice(0, 4).map(child => ({
      id: child.id, name: t(child.agent as Role), model: child.model ? label(child.model, models()) : "", task: child.title ?? "", open: () => ctx.ui.router.navigate({ type: "session", sessionID: child.id }), stop: guard(() => ctx.client.session.interrupt({ sessionID: child.id })),
    })) : []
    const remove = ctx.ui.slot({ append: "session.composer.top", render: props => <Show when={busy(props.sessionID).length}><Working context={ctx} helpers={busy(props.sessionID)} stop={t("stop")} /></Show> })
    ctx.keymap.layer(() => ({ mode: "global", commands: [
      { id: "routing.map", title: t("map"), group: t("title"), palette: true, slash: { name: "routing" }, run: guard(async () => { await sync().catch(() => {}); open() }) }, // another window may have changed them
      { id: "routing.coding", title: t("coding"), group: t("title"), palette: true, slash: { name: "coding" }, run: guard(async () => { await sync().catch(() => {}); openCoding() }) },
    ] }))
    return () => remove()
  },
})
