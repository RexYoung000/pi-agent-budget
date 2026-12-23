import type { BudgetConfig } from "../config.js";
import { fields, rules, validRates, type Catalog, type Rates } from "../core/billing.js";
import { BUILTIN_PRICE_DATE, lookupModelPrice } from "../core/pricing.js";
import { t } from "../i18n/index.js";
import type { LocalizedSettingItem } from "../ui/localized-settings-list.js";

function format(rates: Rates) {
  return fields.map(k => rates[k]).join(" / ");
}

export function priceRows(config: BudgetConfig, provider: string, model: string, catalog?: Catalog): LocalizedSettingItem[] {
  const { rates, factor } = rules(config, provider, model);
  const rows: LocalizedSettingItem[] = [];
  function add(label: string, currentValue: string, description = t("billing.order")) {
    rows.push({ id: `price-${rows.length}`, label, currentValue, description });
  }
  const multiplier = factor === undefined ? "—" : `×${factor}`;
  add(t("billing.active"), rates ? t("billing.flat") : factor !== undefined ? multiplier : t("billing.reference"), "/budget price");
  add("USD / 1M tokens", t("billing.order"));
  if (catalog && validRates(catalog)) {
    add(t("billing.catalog"), format(catalog));
    for (const tier of catalog.tiers ?? []) {
      add(`${t("billing.tier")} > ${tier.inputTokensAbove}`, format(tier));
    }
  } else {
    const builtin = lookupModelPrice(model);
    if (builtin && builtin.cacheRead != null && builtin.cacheWrite != null) {
      add(`${t("billing.builtin")} ${builtin.currency ?? "USD"}/1M`, format({ ...builtin, cacheRead: builtin.cacheRead, cacheWrite: builtin.cacheWrite }), BUILTIN_PRICE_DATE);
    } else add(t("billing.catalog"), "—", "/budget price");
  }
  add(t("billing.flat"), rates ? format(rates) : "—", "/budget price 2 10 0.2 2  ·  /budget price reset");
  add(t("billing.factor"), multiplier, "/budget multiplier 0.5  ·  /budget multiplier reset");
  return rows;
}
