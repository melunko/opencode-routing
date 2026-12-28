/** The helpers a main session can hand work to, in the order they are shown. */
export const roles = ["scout", "planner", "worker", "heavy"] as const
export type Role = typeof roles[number]
export interface Choice { providerID: string; id: string; /** Reasoning effort, one of the model's own variants. */ variant?: string }
export interface Settings {
  on: boolean
  /** Only the user fills these in. A role without a model does not exist for the main session. */
  models: Partial<Record<Role, Choice>>
  /** How readily the main session hands work out. */
  delegate: "asked" | "worth" | "often"
  /** A permission question before each start of the heavy worker. */
  askHeavy: boolean
  ui: "auto" | "en" | "pl"
}
export const defaults: Settings = { on: true, models: {}, delegate: "worth", askHeavy: true, ui: "auto" }
/** Saved settings may come from an older version or be damaged. */
export function normalize(value: unknown): Settings {
  const input = (value && typeof value === "object" ? value : {}) as Partial<Settings>
  const pick = <T extends string>(item: unknown, allowed: readonly T[], fallback: T) => allowed.includes(item as T) ? item as T : fallback
  const flag = (item: unknown, fallback: boolean) => typeof item === "boolean" ? item : fallback
  const text = (item: unknown): item is string => typeof item === "string" && !!item
  const models: Settings["models"] = {}
  for (const role of roles) {
    const choice = input.models?.[role]
    if (text(choice?.providerID) && text(choice?.id)) models[role] = { providerID: choice.providerID, id: choice.id, ...(text(choice.variant) ? { variant: choice.variant } : {}) }
  }
  return { on: flag(input.on, defaults.on), models, delegate: pick(input.delegate, ["asked", "worth", "often"], defaults.delegate), askHeavy: flag(input.askHeavy, defaults.askHeavy), ui: pick(input.ui, ["auto", "en", "pl"], defaults.ui) }
}
/** The roles that work now. */
export const active = (settings: Settings) => settings.on ? roles.filter(role => settings.models[role]) : []
