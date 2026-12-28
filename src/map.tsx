import type { Plugin } from "@opencode/plugin/tui"
import type { BoxRenderable } from "@opentui/core"
import { createMemo, createSignal, For, Show } from "solid-js"
import { helpLines } from "./i18n.ts"

export interface Row {
  key: string
  /** The line that ties a helper to the main session. */
  branch?: string
  name: string
  value: string
  tone?: "warning" | "muted"
  /** What the row is for, in a few words; dropped first when the window is narrow. */
  gist?: string
  note?: string
  help: string
  run: () => void
}
const clip = (text: string, length: number) => text.length > length ? `${text.slice(0, Math.max(0, length - 1))}…` : text

/** The whole routing on one screen: who gets the work, on which model, and the few rules around it. */
export function RoutingMap(props: { context: Plugin.Context; title: string; close: string; keys: string; groups: Row[][]; first?: string }) {
  const theme = () => props.context.theme
  const groups = createMemo(() => props.groups) // built from the whole model list, so once per change is enough
  const rows = () => groups().flat()
  const [selected, setSelected] = createSignal(props.first ?? rows()[0]!.key)
  const current = () => rows().find(row => row.key === selected()) ?? rows()[0]!
  const move = (by: number) => { const list = rows(); setSelected(list[(list.findIndex(row => row.key === current().key) + by + list.length) % list.length]!.key) }
  // Created in here, the keys belong to the dialog and are free again when it closes.
  props.context.keymap.layer(() => ({ mode: "modal", priority: 100, commands: [
    { title: "↑", bind: "up", run: () => move(-1) }, { title: "↓", bind: "down", run: () => move(1) }, { title: "↵", bind: "return", run: () => current().run() },
  ] }))
  let box: BoxRenderable | undefined
  const [width, setWidth] = createSignal(Math.min(88, props.context.renderer.terminalWidth - 2) - 6)
  const names = () => Math.max(...rows().map(row => (row.branch?.length ?? 0) + row.name.length)) + 2
  const room = () => width() - names() - 2
  /** Columns behind the values: the short descriptions and what was used. */
  const behind = () => Math.max(...rows().map(row => row.gist?.length ?? 0)) + (rows().some(row => row.note) ? 14 : 0)
  // A long model name is cut only when there is no room, because its end holds the effort.
  const values = () => Math.min(Math.max(...rows().map(row => row.value.length)), Math.max(36, room() - behind() - 2)) + 2
  /** The short descriptions stand in all rows or in none. */
  const wide = () => values() + behind() <= room()
  const warning = () => theme().text.feedback?.warning?.base ?? theme().text.base
  function Line(line: { row: Row }) {
    const active = () => line.row.key === current().key
    const strong = () => active() ? theme().text.action?.primary?.focused ?? theme().text.base : undefined
    const note = () => line.row.note && line.row.value.length + line.row.note.length + 2 <= room() ? line.row.note : ""
    const gist = () => wide() ? line.row.gist ?? "" : ""
    return (
      <box flexDirection="row" paddingX={1} backgroundColor={active() ? theme().background?.action?.primary?.focused ?? theme().background?.raised?.high : undefined}
        onMouseMove={() => setSelected(line.row.key)} onMouseUp={() => line.row.run()}>
        <text flexShrink={0} width={names()} wrapMode="none" fg={strong() ?? theme().text.base}><span style={{ fg: strong() ?? theme().text.muted }}>{line.row.branch ?? ""}</span>{line.row.name}</text>
        <text width={gist() ? values() : room() - (note() ? note()!.length : 0)} flexShrink={0} wrapMode="none" fg={strong() ?? (line.row.tone === "warning" ? warning() : line.row.tone === "muted" ? theme().text.muted : theme().text.base)}>{clip(line.row.value, gist() ? values() - 2 : room() - (note() ? note().length + 1 : 0))}</text>
        <Show when={gist()}><text flexGrow={1} flexShrink={1} minWidth={0} wrapMode="none" fg={strong() ?? theme().text.muted}>{gist()}</text></Show>
        <text flexShrink={0} wrapMode="none" fg={strong() ?? theme().text.muted}>{note()}</text>
      </box>
    )
  }
  return (
    <box ref={element => { box = element }} onSizeChange={() => { if (box) setWidth(box.width - 6) }} flexDirection="column" paddingX={3} paddingBottom={1} gap={1}>
      <box flexDirection="row" justifyContent="space-between" paddingX={1}>
        <text fg={theme().text.base} wrapMode="none"><b>{props.title}</b></text>
        <text fg={theme().text.muted}>{props.close}</text>
      </box>
      <For each={groups()}>{group => <box flexDirection="column"><For each={group}>{row => <Line row={row} />}</For></box>}</For>
      <box paddingX={1} height={helpLines(width())}><text fg={theme().text.muted} wrapMode="word">{current().help}</text></box>
      <Show when={props.context.renderer.terminalHeight >= 24}><box paddingX={1}><text fg={theme().text.muted} wrapMode="none">{props.keys}</text></box></Show>
    </box>
  )
}

export interface Helper { id: string; name: string; model: string; task: string; open: () => void; stop: () => void }
/** Who works right now and on which model, which OpenCode's own row leaves out. Esc stops only the main session, so each helper has its own stop. */
export function Working(props: { context: Plugin.Context; helpers: Helper[]; stop: string }) {
  const theme = () => props.context.theme
  return (
    <box flexDirection="column" paddingX={2} paddingBottom={1}>
      <For each={props.helpers}>{helper => (
        <box flexDirection="row" columnGap={2}>
          <box flexDirection="row" flexShrink={1} minWidth={0} onMouseDown={event => { event.stopPropagation(); event.preventDefault(); helper.open() }}>
            <text flexShrink={0} wrapMode="none" fg={theme().text.action?.primary?.base ?? theme().text.base}>→ {helper.name}</text>
            <text flexShrink={1} minWidth={0} wrapMode="none" fg={theme().text.muted}> · {helper.model} · {helper.task}</text>
          </box>
          <text flexShrink={0} wrapMode="none" fg={theme().text.base} onMouseDown={event => { event.stopPropagation(); event.preventDefault(); helper.stop() }}>■ {props.stop}</text>
        </box>
      )}</For>
    </box>
  )
}
