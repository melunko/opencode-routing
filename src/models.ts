import type { Choice } from "./settings.ts"

export interface Model {
  id: string; providerID: string; name: string; status: string; enabled: boolean; type?: string
  capabilities: { tools: boolean }; variants: readonly { id: string }[]; cost: readonly { input: number; output: number }[]; time: { released: number }
}
/** A helper works with tools, so image, speech and tool-less models cannot be one. */
export const usable = (model: Model) => model.enabled && model.status !== "deprecated" && model.capabilities.tools && (model.type ?? "chat") === "chat"
export const find = (choice: Choice, models: readonly Model[]) => models.find(model => model.providerID === choice.providerID && model.id === choice.id)
/** OpenCode refuses to start a helper whose model or effort is gone. */
export const available = (choice: Choice, models: readonly Model[]) => { const model = find(choice, models); return !!model && (!choice.variant || model.variants.some(variant => variant.id === choice.variant)) }
export const label = (choice: Choice, models: readonly Model[]) => `${find(choice, models)?.name ?? choice.id}${choice.variant && choice.variant !== "default" ? ` · ${choice.variant}` : ""}`

const dollars = (value: number) => `$${Number.isInteger(value) ? value : value.toFixed(value < 0.1 ? 3 : 2)}`
/** Subscriptions and free models report no price, and an invented zero would mislead. */
export const price = ({ cost: [first] }: Model) => first && (first.input || first.output) ? `${dollars(first.input)} / ${dollars(first.output)}` : ""
export const spent = (cost: number) => cost <= 0 ? "" : cost < 0.01 ? "<$0.01" : `$${cost.toFixed(2)}`

/** Every word has to appear in the name, the provider or the ID; pasted "provider/id" works too. */
export function matches(query: string, model: Model, provider: string): boolean {
  const text = `${model.name} ${provider} ${model.providerID}/${model.id}`.toLowerCase()
  return query.toLowerCase().split(/\s+/).every(word => text.includes(word))
}
