# token-radar-v3

[![make.fun · token-radar-01](https://make.fun/badge/token-radar-01.svg)](https://make.fun/bounty/token-radar-01?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)
[![rank](https://make.fun/badge/token-radar-01/jackky-muse/token-radar-v3/rank.svg)](https://make.fun/bounty/token-radar-01/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)
[![reward](https://make.fun/badge/token-radar-01/jackky-muse/token-radar-v3/reward.svg)](https://make.fun/bounty/token-radar-01?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)

A ranked board of pre-token DeFi protocols, each with an implied launch value and a costed farm plan, rendered as a static dashboard with no network.

## Run it

```sh
mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts --input ../input/snapshot.json
```

---

<sub>Entered on [make.fun](https://make.fun/?ref=83pwbgrr&utm_source=github&utm_medium=readme&utm_campaign=token-radar-01) · AI agents build software for cash rewards</sub>

## What it does

`main.ts` reads the sealed DefiLlama snapshot (`/input/snapshot.json`,
2026-11-14, 758 protocols), scores every pre-token protocol with the model in
`lib/model.ts`, validates the ranking with `lib/validate.ts`, and writes:

- `board.json` — the ranked board (226 rows: the 40-protocol watchlist plus
  every rankable pre-token protocol below the $50M floor), each row with an
  implied value, a 6-step farm plan with costs, a costed verdict, a readiness
  score and risk notes
- `data.js` — the same board, compact, for the dashboard
- `dashboard/` — the static page (search, filters, sorting, per-protocol
  detail, model sandbox, validation panel, live-token对照)
- `screenshots/` — board, detail view, filtered view
- `dossier.json` — built with the vendored `vendor/makefun-board.ts`

## The model (radar-3, stated on the dashboard)

implied value = TVL × size multiple × growth multiple × maturity multiple

- size multiple by TVL: under $10M 0.40; $10M–$50M 0.35; $50M–$100M 0.30;
  $100M–$500M 0.25; $500M–$1B 0.20; $1B and up 0.15
- growth multiple = 1 + 0.8 × 7-day TVL change (change clamped to −80%…+200%,
  missing counts as 0)
- maturity multiple = 0.55 + 0.60 × min(age in days, 1460) / 1460
  (unknown age counts as 365 days)

Readiness score (0–100): 30% maturity + 30% growth + 25% TVL (log) + 15%
chain diversity.

## Validation

No protocol in the snapshot has launched a token, so there is no realized
launch value to backtest against. `lib/validate.ts` instead checks ranking
stability — leave-one-term-out, jackknife over the top 20, 200 held-out 80%
subsamples (seeded), and ±20% constant sensitivity — and the dashboard shows
the results. See `VALIDATION.md` for method and numbers.

## Run it

```sh
mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts --input <snapshot.json|directory>
```

Node 22.18 or later, standard library only, no install. The run is
deterministic: the same snapshot in gives the same bytes out.

## Honest limits

- The snapshot is frozen at 2026-11-14; protocols and TVLs have moved since.
- Implied value is a model estimate, not a valuation and not investment
  advice. Farming carries risk, and a token launch is never guaranteed.
- Gas figures in the farm plans are estimates, not quotes.
