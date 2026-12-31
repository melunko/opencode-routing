export const roles = ["scout", "planner", "worker", "heavy"] as const
export type Role = typeof roles[number]
export interface Choice { providerID: string; id: string; variant?: string }
export interface Settings {
  on: boolean; models: Partial<Record<Role, Choice>>; delegate: "asked" | "worth" | "often"; askHeavy: boolean; finder: boolean; language: "en" | "pl"
  coding: { on: boolean; rules: boolean; lean: boolean; errors: boolean; finish: boolean; memory: number }
}
export interface Model {
  id: string; providerID: string; name: string; status: string; enabled: boolean; type?: string
  capabilities: { tools: boolean }; variants: { id: string }[]; cost: { input: number; output: number }[]; time: { released: number }
}
export const choices: number[] = [60_000, 100_000, 170_000, 250_000, 400_000]
/** The same limits as in the server part, src/settings.ts. */
export const least = 50_000
export function readTokens(text: string): number | undefined {
  const digits = text.replace(/[\s.,_]/g, "").match(/^(\d{1,8})(k|tys)?$/i)
  if (!digits) return
  const number = Number(digits[1]), tokens = digits[2] || number < 10_000 ? number * 1000 : number
  return tokens >= least && tokens <= 10_000_000 ? tokens : undefined
}
/** A helper works with tools, so image, speech and tool-less models cannot be one. */
export const usable = (model: Model) => model.enabled && model.status !== "deprecated" && model.capabilities.tools && (model.type ?? "chat") === "chat"
/** OpenCode refuses to start a helper whose model or effort is gone. */
export const available = (choice: Choice, models: readonly Model[]) => models.some(model => model.providerID === choice.providerID && model.id === choice.id && (!choice.variant || model.variants.some(variant => variant.id === choice.variant)))
/** Subscriptions and free models report no price, and an invented zero would mislead. */
export const price = ({ cost: [first] }: Model, money: (amount: number) => string) => first && (first.input || first.output) ? `${money(first.input)} / ${money(first.output)}` : ""

const plain = (text: string) => text.toLowerCase().replace(/[^\p{L}\p{N}/:]+/gu, "-").replace(/^-+|-+$/g, "")
/** "deepseek/deepseek-v4.1-flash:nitro": who made it, its name, and the route or variant after the colon. */
function parts(id: string) {
  const [path = "", suffix = ""] = plain(id).split(":"), at = path.lastIndexOf("/")
  return { maker: at < 0 ? "" : path.slice(0, at).split("/").pop()!, name: path.slice(at + 1), suffix }
}
export interface Found { name: string; models: Model[] }
/**
 * Models for what was typed or pasted, one group for each model, however many providers have it. A technical name finds that very model.
 * `dropped` is its ending when no provider lists it, such as OpenRouter's ":nitro".
 */
export function find(text: string, models: readonly Model[], provider: (id: string) => string): { groups: Found[]; dropped: string } {
  const wanted = parts(text.trim().replace(/^https?:\/\/[^/]+\/(models\/)?/i, ""))
  if (!wanted.name) return { groups: [], dropped: "" }
  // Some providers leave the maker out, and then the name alone must do.
  const alike = models.filter(model => { const own = parts(model.id); return own.name === wanted.name && (!own.maker || !wanted.maker || own.maker === wanted.maker) })
  const exact = wanted.suffix ? alike.filter(model => parts(model.id).suffix === wanted.suffix) : []
  const same = exact.length ? exact : alike.filter(model => !parts(model.id).suffix)
  const words = plain(text).split(/[-/:]+/).filter(Boolean)
  const list = same.length ? same : models.filter(model => { const all = plain(`${model.name} ${model.id} ${provider(model.providerID)}`); return words.every(word => all.includes(word)) })
  const groups = new Map<string, Found>()
  for (const model of [...list].sort((one, two) => two.time.released - one.time.released || provider(one.providerID).localeCompare(provider(two.providerID)))) {
    const { name, suffix } = parts(model.id), key = `${name}:${suffix}`, group = groups.get(key)
    if (group) group.models.push(model); else groups.set(key, { name: model.name, models: [model] })
  }
  return { groups: [...groups.values()], dropped: same.length && wanted.suffix && !exact.length ? `:${wanted.suffix}` : "" }
}
