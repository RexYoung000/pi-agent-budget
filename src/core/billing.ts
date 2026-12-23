import type { BudgetConfig } from "../config.js";
import { calculateCostFromTokens } from "./pricing.js";
import { effectiveExchangeRate } from "./exchange-rate.js";

export const fields = ["input", "output", "cacheRead", "cacheWrite"] as const;
export type Rates = Record<typeof fields[number], number>;
export type Catalog = Rates & { tiers?: readonly (Rates & { inputTokensAbove: number })[] };
type Amount = Rates & { total: number };
type Usage = Partial<Rates> & { cost?: Partial<Amount>; cacheWrite1h?: number };
export interface Billing {
  provider: string;
  referenceUsd: number | null;
  source: "pi" | "catalog" | "builtin" | "unknown" | "zero";
  rule: "model" | "multiplier" | "reference" | "unknown";
  multiplier?: number;
}

function valid(n: unknown): n is number {
  return typeof n === "number" && Number.isFinite(n) && n >= 0;
}
export function validRates(r?: Rates): r is Rates {
  return !!r && fields.every(k => valid(r[k]));
}
export function rules(config: BudgetConfig, provider: string, model: string) {
  const rates = config.modelRates?.[provider]?.[model];
  const factor = config.providerMultipliers?.[provider];
  return { rates: validRates(rates) ? rates : undefined, factor: valid(factor) ? factor : undefined };
}

function estimate(u: Usage, rates: Rates, longWrites = 0): Amount {
  const input = (u.input ?? 0) * rates.input / 1e6;
  const output = (u.output ?? 0) * rates.output / 1e6;
  const cacheRead = (u.cacheRead ?? 0) * rates.cacheRead / 1e6;
  const cacheWrite = (((u.cacheWrite ?? 0) - longWrites) * rates.cacheWrite + longWrites * rates.input * 2) / 1e6;
  return { input, output, cacheRead, cacheWrite, total: input + output + cacheRead + cacheWrite };
}

function scale(c: Partial<Amount>, factor: number): Amount {
  const part = (n?: number) => valid(n) ? n * factor : 0;
  return { input: part(c.input), output: part(c.output), cacheRead: part(c.cacheRead),
    cacheWrite: part(c.cacheWrite), total: part(c.total) };
}

export function bill(config: BudgetConfig, provider: string, model: string, u: Usage, catalog?: Catalog) {
  let source: Billing["source"] = "unknown";
  let reference: Amount | undefined;
  if (valid(u.cost?.total)) {
    source = u.cost.total === 0 ? "zero" : "pi";
    reference = scale(u.cost, u.cost.total === 0 ? 0 : 1);
  } else if (catalog && validRates(catalog)) {
    // Pi counts cached context toward the highest strictly exceeded tier.
    const context = (u.input ?? 0) + (u.cacheRead ?? 0) + (u.cacheWrite ?? 0);
    let rates: Rates = catalog;
    let threshold = -1;
    for (const tier of catalog.tiers ?? []) {
      if (validRates(tier) && tier.inputTokensAbove > threshold && context > tier.inputTokensAbove) {
        rates = tier;
        threshold = tier.inputTokensAbove;
      }
    }
    if (fields.some(k => rates[k] > 0)) {
      reference = estimate(u, rates, u.cacheWrite1h);
      source = "catalog";
    }
  } else {
    const c = calculateCostFromTokens(u.input ?? 0, u.output ?? 0, u.cacheRead ?? 0, u.cacheWrite ?? 0, model, effectiveExchangeRate(config));
    if (c) {
      source = "builtin";
      reference = { input: c.inputCost, output: c.outputCost, cacheRead: c.cacheReadCost, cacheWrite: c.cacheWriteCost, total: c.total };
    }
  }
  const { rates, factor } = rules(config, provider, model);
  let rule: Billing["rule"] = "reference";
  if (rates) rule = "model";
  else if (!reference && factor !== 0) rule = "unknown";
  else if (factor !== undefined) rule = "multiplier";
  const cost = rates ? estimate(u, rates) : scale(reference ?? {}, factor ?? 1);
  const billing: Billing = { provider, referenceUsd: reference?.total ?? null, source, rule,
    multiplier: rule === "multiplier" ? factor : undefined };
  return { cost, billing };
}

export function changeRule(config: BudgetConfig, provider: string, model: string, command: "price" | "multiplier", args: string[]): BudgetConfig | undefined {
  const reset = args.length === 1 && args[0] === "reset";
  const values = args.map(Number);
  if (!provider || !model) return;
  if (!reset) {
    if (args.length !== (command === "price" ? 4 : 1)) return;
    if (!args.every(x => /^(?:\d+\.?\d*|\.\d+)$/.test(x)) || !values.every(valid)) return;
  }
  if (command === "multiplier") {
    const providerMultipliers = { ...config.providerMultipliers };
    if (reset) delete providerMultipliers[provider];
    else return { ...config, providerMultipliers: { ...providerMultipliers, [provider]: values[0]! } };
    return { ...config, providerMultipliers };
  }
  let models = { ...config.modelRates?.[provider] };
  if (reset) delete models[model];
  else {
    const [input, output, cacheRead, cacheWrite] = values as [number, number, number, number];
    models = { ...models, [model]: { input, output, cacheRead, cacheWrite } };
  }
  return { ...config, modelRates: { ...config.modelRates, [provider]: models } };
}
