# pi-agent-budget

> Pi extension: real-time AI coding cost tracking with budget limits and native CNY pricing for Chinese models.

Track token usage and costs as you chat with AI. A live widget sits below the input box showing your spending, with soft/hard budget limits to prevent surprise bills.

---

## Check and adjust pricing

`/budget price` shows the selected provider/model, Pi rates and active rule. Rates are **USD per million tokens**, in order: input, output, cache read, cache write. Commands target the currently selected provider/model:

```
/budget multiplier 0.5        # half the reference cost for this provider
/budget price 2 10 0.2 2      # flat rates for this provider + model, instead of multiplier
/budget price reset           # remove this model override
/budget multiplier reset      # remove this provider multiplier
```

A zero multiplier or four zero rates explicitly track free usage. Changes affect future requests only. Budget checks, widget and reports use estimated spend, not verified invoice charges. Reference uses Pi usage cost, or, if absent, Pi model rates including tiers, then an exact built-in ID. Pi zero is not repriced. Unknown costs are excluded; totals can be incomplete. Old records have no reference breakdown. Pi catalog updates are managed by Pi (`pi update --models` on supported versions).

## Features

- 👁️ **Real-time cost tracking** — every assistant message is recorded: tokens × pricing = cost
- 📊 **Status bar widget** — live display below the editor: `¥0.16 / ¥10.00 ██░░░░` (model + cost + budget + progress bar)
- 🇨🇳 **CNY pricing for Chinese models** — deepseek / qwen / glm / kimi / doubao priced in RMB with auto FX conversion (1 USD ≈ 7.2 CNY)
- 🛡️ **Soft/hard budget limits** — 80% triggers a warning card, 100% blocks further input
- 📈 **`/budget` dashboard** — overview + budget settings + pricing table + config, all in a TUI panel
- 📋 **`/budget report`** — cost breakdowns by model / tool / session

---

## Install

```bash
pi install npm:pi-agent-budget
```

> Requires Node.js 22.13+ (or any Node build with `node:sqlite`). No native addons, no compile step, no network-downloaded binaries.

---

## Commands

```
/budget                     # Dashboard (overview / budget / pricing / settings)
/budget set <amount>        # Set session budget in USD      e.g. /budget set 2
/budget set project <amount> # Set project daily budget in USD
/budget report [range]      # Cost report             e.g. /budget report week
/budget by <dim> [range]    # Slice by model / tool / session
/budget widget              # Widget appearance settings
/budget export              # Export cost data
/budget fx                  # Show active USD/CNY rate
/budget fx auto             # Enable automatic daily updates
/budget fx fixed 7.1        # Fix 1 USD = 7.1 CNY
/budget fx refresh          # Refresh now (automatic mode)
```

---

## Configuration

Edit via `/budget config` or `~/.pi/budget.json`:

```json
{
  "session": { "usd": 2.00 },
  "pricingAnchor": "followModel",
  "exchangeRate": { "mode": "auto" },
  "widget": {
    "placement": "belowEditor",
    "compact": false,
    "showModel": true,
    "showProgressBar": true,
    "showContextWindow": true
  }
}
```

| Setting | Description | Default |
|---|---|---|
| `session.usd` | Session budget in USD | Unlimited |
| `exchangeRate.mode` | `auto` (daily reference rate) or `fixed` | `auto` |
| `exchangeRate.fixedRate` | CNY per USD, positive number used in fixed mode | Current effective rate when selected in UI |
| `pricingAnchor` | Currency anchor: `followModel` / `cny` / `usd` | `followModel` |
| `widget.placement` | Widget position: `belowEditor` / `aboveEditor` | `belowEditor` |
| `widget.compact` | Minimal mode (cost only) | `false` |
| `softLimitRatio` | Soft limit threshold | `0.8` |
| `hardLimitRatio` | Hard limit threshold | `1.0` |

### Currency handling

- **`followModel` (default)**: Chinese models (deepseek/qwen/glm etc.) display in ¥, Western models display in $
- **`cny`**: Everything in RMB, budget presets use RMB amounts
- **`usd`**: Everything in USD

Language changes only UI text, not currency. The dashboard budget page, overview, widget, limit dialogs and reports use the selected display currency. Budget selections and limit-dialog inputs are converted back to USD before saving; changing currency preserves the value of an existing budget. For example, a stored $1 budget displays as ¥7.20 in CNY mode.

`/budget set <amount>` always accepts **USD**, regardless of language or display currency. Configuration and exports also remain in USD. Chinese model price tables are converted to USD internally for cross-model aggregation. All conversions use the active USD/CNY rate:

- **Automatic (default):** fetch the daily reference rate from [Frankfurter](https://frankfurter.dev) at session start when the cache is over 24 hours old. Long sessions check hourly; failed automatic requests retry no sooner than one hour later.
- **Fixed:** `/budget fx fixed 7.1` uses exactly 7.1 CNY per USD and disables online updates. `/budget fx auto` restores automatic mode.
- The dashboard **Pricing** tab shows the rate, mode, source/status and actual data date. It can switch modes and **Refresh exchange rate** immediately. Arbitrary fixed values can be entered with the command above.
- Requests time out after five seconds. Offline/failure preserves the last saved valid rate; without one, the UI labels the built-in **7.2** reference. Failed requests do not update the data date. `PI_OFFLINE=1` disables FX requests too.
- New token-based cost estimates, budget input, widget, overview and reports use the same rate. Existing USD records and budgets are never recalculated. Rates are daily references, not real-time payment settlement rates. Refreshing FX does not update model prices.

---

## Data storage

| File | Purpose |
|---|---|
| `~/.pi/budget.db` | SQLite (costs / budgets / alerts) |
| `~/.pi/budget.json` | User configuration |

---

## Development

```bash
npm run check          # TypeScript type check
npm test               # Currency and dashboard regression tests
pi -e ./src/index.ts   # Local dev testing
```

---

## License

MIT
