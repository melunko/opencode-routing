export const roles = ["scout", "planner", "worker", "heavy"] as const
export type Role = typeof roles[number]
export interface Choice { providerID: string; id: string; variant?: string }
export interface Settings {
  on: boolean; models: Partial<Record<Role, Choice>>; delegate: "asked" | "worth" | "often"; askHeavy: boolean; language: "en" | "pl"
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
