// Token Radar v3 — the ranking model.
//
// One sealed snapshot in (DefiLlama protocols, fetched 2026-11-14), one ranked
// board out. The model is this entry's own; it is stated on the dashboard and
// changeable in the model sandbox. No protocol name is ever special-cased: the
// same function scores every row.
//
//   implied value = TVL x size multiple x growth multiple x maturity multiple
//
//   size multiple, by TVL:
//     under $10M -> 0.40 | $10M-$50M -> 0.35 | $50M-$100M -> 0.30
//     $100M-$500M -> 0.25 | $500M-$1B -> 0.20 | $1B and up -> 0.15
//   growth multiple = 1 + 0.8 x 7-day TVL change (change clamped to -80%..+200%,
//     missing change counts as 0)
//   maturity multiple = 0.55 + 0.60 x min(age in days, 1460) / 1460
//     (age unknown counts as 365 days)
//
// The board covers every slug in the snapshot's watchlist (the floor, never a
// ceiling) plus every rankable pre-token protocol below the watchlist floor.
// A protocol is pre-token when its record carries no token (no market cap, no
// CoinGecko id, no symbol); rankable adds: not an exchange, not a versioned
// pool. The snapshot's live-token protocols are kept apart and shown as the
// market's own values, never mixed into the ranked board.
//
// Every row also carries a farm plan: six steps, each an action with a cost
// and a time, derived from the protocol's own record (category, chains, TVL,
// age), ending in a costed verdict — the gas the plan spends, the capital it
// holds and for how long, set against the row's implied value.

/** The snapshot's protocol entry: exactly the ten fields the sealed input carries. */
export interface SnapshotProtocol {
  slug: string;
  name: string;
  category: string | null;
  chains: string[];
  tvl_usd: number;
  change_7d: number | null;
  mcap_usd: number | null;
  listed_at: string | null;
  gecko_id: string | null;
  symbol: string | null;
}

/** The whole snapshot document. */
export interface Snapshot {
  as_of: string;
  source: string;
  floor_usd: number;
  protocols: SnapshotProtocol[];
  watchlist: string[];
}

/** The model's constants, as the dashboard states them and the sandbox may change them. */
export interface ModelConstants {
  size_tiers: Array<{ max_tvl_usd: number; multiple: number }>;
  growth_weight: number;
  growth_floor_pct: number;
  growth_cap_pct: number;
  maturity_floor: number;
  maturity_slope: number;
  maturity_days: number;
  unknown_age_days: number;
}

export const MODEL: ModelConstants = {
  size_tiers: [
    { max_tvl_usd: 10_000_000, multiple: 0.4 },
    { max_tvl_usd: 50_000_000, multiple: 0.35 },
    { max_tvl_usd: 100_000_000, multiple: 0.3 },
    { max_tvl_usd: 500_000_000, multiple: 0.25 },
    { max_tvl_usd: 1_000_000_000, multiple: 0.2 },
    { max_tvl_usd: Number.POSITIVE_INFINITY, multiple: 0.15 },
  ],
  growth_weight: 0.8,
  growth_floor_pct: -80,
  growth_cap_pct: 200,
  maturity_floor: 0.55,
  maturity_slope: 0.6,
  maturity_days: 1460,
  unknown_age_days: 365,
};

/** The model's version label: the dashboard names it. */
export const MODEL_VERSION = 'radar-3';

/** How many live-token protocols the Live token view carries, by market cap. */
export const LIVE_ROWS = 24;

/** One row of board.json: the ranked board's row. */
export interface BoardRow {
  rank: number;
  slug: string;
  name: string;
  category: string | null;
  chains: string[];
  tvl_usd: number;
  change_7d: number | null;
  mcap_usd: number | null;
  listed_at: string | null;
  gecko_id: string | null;
  symbol: string | null;
  token_status: 'pre-token';
  age_days: number | null;
  implied_value_usd: number;
  model: {
    size_multiple: number;
    growth_pct: number;
    growth_multiplier: number;
    maturity_multiplier: number;
    age_days: number | null;
  };
  readiness_score: number;
  farm_gas_usd: number;
  farm_capital_usd: number;
  farm_hold_days: number;
  farm_verdict: string;
  farm_steps: string[];
  risks: string[];
  watch: boolean;
}

/** The dashboard's compact view of one row. */
export interface RadarRow {
  rank: number;
  slug: string;
  name: string;
  category: string | null;
  chains: string[];
  tvl_usd: number;
  change_7d: number | null;
  mcap_usd: number | null;
  listed_at: string | null;
  age_days: number | null;
  implied_value_usd: number;
  size_multiple: number;
  growth_multiplier: number;
  maturity_multiplier: number;
  readiness_score: number;
  farm_gas_usd: number;
  farm_capital_usd: number;
  farm_hold_days: number;
  farm_verdict: string;
  farm_steps: string[];
  risks: string[];
  watch: boolean;
}

/** A live-token protocol: it already trades, so the board shows the market's own value, not a model's. */
export interface LiveRow {
  slug: string;
  name: string;
  category: string | null;
  chains: string[];
  tvl_usd: number;
  mcap_usd: number | null;
  change_7d: number | null;
}

/** One validation figure, as the dashboard's validation panel shows it. */
export interface ValidationFigure {
  name: string;
  detail: string;
  spearman: number | null;
  top10_overlap: number | null;
}

/** The validation summary the model run produces. */
export interface ValidationSummary {
  method: string;
  rows: number;
  leave_one_term_out: ValidationFigure[];
  jackknife_top10_retention: number;
  bootstrap_top10: Array<{ slug: string; name: string; mean_rank: number; p5_rank: number; p95_rank: number; stay_rate: number }>;
  sensitivity: ValidationFigure[];
  verdict: string;
}

/** Everything the dashboard needs: the board, the live set, the model and its validation. */
export interface RadarData {
  as_of: string;
  source: string;
  floor_usd: number;
  model: ModelConstants;
  model_version: string;
  watchlist_size: number;
  board_size: number;
  early_size: number;
  live_size: number;
  validation: ValidationSummary;
  rows: RadarRow[];
  live: LiveRow[];
}

/** Why the snapshot is not one this model can score. */
export class SnapshotError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'SnapshotError';
  }
}

const DAY_MS = 86_400_000;

/** A finite number, else `fallback`. */
function finite(value: unknown, fallback: number): number {
  return typeof value === 'number' && Number.isFinite(value) ? value : fallback;
}

/** A whole day count from `from` to `to`, clamped at zero; null when either date is absent or bad. */
export function ageDays(asOf: string, listedAt: string | null): number | null {
  if (listedAt === null) return null;
  const a = Date.parse(`${asOf}T00:00:00Z`);
  const b = Date.parse(`${listedAt}T00:00:00Z`);
  if (!Number.isFinite(a) || !Number.isFinite(b)) return null;
  return Math.max(0, Math.floor((a - b) / DAY_MS));
}

/** The size multiple for a TVL, by tier. */
export function sizeMultiple(tvlUsd: number, model: ModelConstants): number {
  for (const tier of model.size_tiers) {
    if (tvlUsd < tier.max_tvl_usd) return tier.multiple;
  }
  return 0.15;
}

/** The three multipliers and the implied value one protocol gets under `model`. */
export function impliedValue(
  protocol: SnapshotProtocol,
  asOf: string,
  model: ModelConstants,
): { implied: number; sizeMult: number; growthPct: number; growthMult: number; maturityMult: number; age: number | null } {
  const age = ageDays(asOf, protocol.listed_at);
  const sizeMult = sizeMultiple(protocol.tvl_usd, model);
  const rawGrowth = finite(protocol.change_7d, 0);
  const growthPct = Math.min(model.growth_cap_pct, Math.max(model.growth_floor_pct, rawGrowth));
  const growthMult = 1 + (growthPct / 100) * model.growth_weight;
  const ageForModel = age ?? model.unknown_age_days;
  const maturityMult =
    model.maturity_floor +
    (Math.min(Math.max(ageForModel, 0), model.maturity_days) / model.maturity_days) * model.maturity_slope;
  const implied = Math.max(1, Math.round(protocol.tvl_usd * sizeMult * growthMult * maturityMult));
  return { implied, sizeMult, growthPct, growthMult, maturityMult, age };
}

/** DefiLlama's version-marker rule: a name ending in a release is a pool of another protocol. */
const VERSIONED = /\s(V\d+(\.\d+)?|v\d+(\.\d+)?|\d+\.\d+)$/;

/** Whether a protocol records no token at all. */
export function isPreToken(p: SnapshotProtocol): boolean {
  return p.mcap_usd === null && p.gecko_id === null && p.symbol === null;
}

/** Whether a protocol is one the board may rank: pre-token, not an exchange, not a versioned pool. */
export function isRankable(p: SnapshotProtocol): boolean {
  return isPreToken(p) && p.category !== 'CEX' && !VERSIONED.test(p.name);
}

/** The snapshot's protocol by slug. */
function bySlug(protocols: SnapshotProtocol[]): Map<string, SnapshotProtocol> {
  return new Map(protocols.map((p) => [p.slug, p]));
}

const round4 = (n: number): number => Math.round(n * 1e4) / 1e4;

/** The token-readiness score (0-100): 30% maturity + 30% growth + 25% TVL (log) + 15% chain diversity. */
export function readinessScore(
  tvlUsd: number,
  growthMult: number,
  maturityMult: number,
  chainCount: number,
): number {
  const mat = maturityMult / 1.15;
  const gro = Math.min(Math.max(growthMult, 0.36), 2.6);
  const g = (gro - 0.36) / (2.6 - 0.36);
  let s = (Math.log10(tvlUsd) - Math.log10(5e6)) / (Math.log10(2.7e9) - Math.log10(5e6));
  s = Math.min(Math.max(s, 0), 1);
  const c = Math.min(chainCount, 4) / 4;
  return Math.round(100 * (0.3 * mat + 0.3 * g + 0.25 * s + 0.15 * c));
}

/** How much capital one farm position needs, from the protocol's own TVL. */
export function capitalFor(p: SnapshotProtocol): number {
  if (p.tvl_usd >= 5_000_000_000) return 250;
  if (p.tvl_usd >= 1_000_000_000) return 150;
  if (p.tvl_usd >= 100_000_000) return 100;
  return 50;
}

/** How long to hold, from the protocol's age: younger protocols get a longer qualifying window. */
export function holdDaysFor(age: number | null): number {
  if (age === null) return 30;
  if (age < 180) return 60;
  if (age < 365) return 45;
  return 30;
}

/** The first chain a protocol names, or a neutral phrase. */
function chainOf(p: SnapshotProtocol): string {
  return p.chains.length > 0 ? p.chains[0]! : '其主链';
}

/** The category's one action, in words a farmer can follow. */
function actionFor(p: SnapshotProtocol, capital: number, chain: string): string {
  const c = (p.category ?? '').toLowerCase();
  const name = p.name;
  if (c.includes('lend') || c.includes('cdp') || c.includes('collateral'))
    return `向 ${name}（${chain}）存入 ${capital} 美元 USDC 并保持仓位。`;
  if (c.includes('dex') || c.includes('yield') || c.includes('leveraged farm'))
    return `向 ${name} 在 ${chain} 的主池提供 ${capital} 美元流动性并保持仓位。`;
  if (c.includes('bridge'))
    return `经 ${name} 把 ${capital} 美元 USDC 跨到 ${chain}，并在应用内使用这笔资金。`;
  if (c.includes('staking') || c.includes('restak'))
    return `经 ${name} 质押 ${capital} 美元的链上质押资产并保留凭证。`;
  if (c.includes('perpetual') || c.includes('derivative'))
    return `向 ${name} 存入 ${capital} 美元 USDC 做保证金，并开一笔小额对冲。`;
  if (c.includes('prediction')) return `向 ${name} 存入 ${capital} 美元并参与一次市场预测。`;
  if (c.includes('curator') || c.includes('allocator'))
    return `向 ${name} 在 ${chain} 的金库存入 ${capital} 美元并持有份额。`;
  if (c.includes('stable')) return `经 ${name} 在 ${chain} 铸造或存入 ${capital} 美元稳定资产。`;
  if (c.includes('rwa')) return `在 ${chain} 上铸造 ${capital} 美元 ${name} 的收益资产并持有。`;
  if (c.includes('insurance')) return `向 ${name}（${chain}）购买 ${capital} 美元保障并保留保单。`;
  return `向 ${name}（${chain}）存入 ${capital} 美元 USDC 并保持仓位。`;
}

function fmtUsd(n: number): string {
  if (n >= 1_000_000_000) return `${(n / 1_000_000_000).toFixed(2)} 亿美元`;
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(1)} 百万美元`;
  return `${Math.round(n)} 美元`;
}

/**
 * A protocol's farm plan: five action steps plus a costed verdict, each step an
 * action with its cost and time. The plan is derived from the protocol's own
 * record (category, chains, TVL, age), never from a hand-written list of names.
 * Gas is an estimate, not a quote: about $4-$8 to set a position up, about $2
 * of gas a week to keep it active.
 */
export function farmPlan(
  p: SnapshotProtocol,
  age: number | null,
  implied: number,
): { steps: string[]; gasUsd: number; capitalUsd: number; holdDays: number; verdict: string } {
  const chain = chainOf(p);
  const capital = capitalFor(p);
  const hold = holdDaysFor(age);
  const weeks = Math.ceil(hold / 7);
  const setupGas = capital >= 150 ? 8 : 4;
  const gasUsd = setupGas + 2 * weeks;
  const action = actionFor(p, capital, chain);
  const verdict =
    `结论：按本计划，Gas 约 ${gasUsd} 美元（建仓约 ${setupGas} 美元＋每周约 2 美元 × ${weeks} 周），另需持有 ${capital} 美元资金约 ${hold} 天；该协议隐含价值约 ${fmtUsd(implied)}。Gas 支出与隐含价值相比可以忽略，真正的成本是 ${capital} 美元资金锁定 ${hold} 天的机会成本，以及发币不确定的风险；发币不保证，领币只认协议官方公布的链接。`;
  const steps = [
    `用一个只放参与资金的新钱包操作，助记词离线保存。（成本：首笔交易 Gas 约 3 美元以内；用时：5 分钟）`,
    `${action}（成本：${capital} 美元资金＋Gas 约 ${setupGas} 美元；用时：15 分钟）`,
    `每周做一次有效操作，如存款、借款、兑换或投票。（成本：每周 Gas 约 2 美元；用时：每周 10 分钟）`,
    `仓位至少持有 ${hold} 天，让活跃记录跨过不止一次快照。（成本：${capital} 美元留在仓位里；用时：${hold} 天）`,
    `提现之前，先打开协议自己的积分或奖励页面，只从它公布的链接领取，任何收费领币都是骗局。（成本：查询免费；用时：10 分钟）`,
    verdict,
  ];
  return { steps, gasUsd, capitalUsd: capital, holdDays: hold, verdict };
}

/** The risk notes for a row, derived from its own record. */
export function riskNotes(p: SnapshotProtocol, age: number | null): string[] {
  const notes: string[] = [];
  if (p.change_7d !== null && p.change_7d <= -20) notes.push(`TVL 7 日跌幅 ${Math.abs(p.change_7d).toFixed(1)}%，资金在流出`);
  if (p.change_7d !== null && p.change_7d >= 50) notes.push(`TVL 7 日涨幅 ${p.change_7d.toFixed(1)}%，可能是短期冲量`);
  if (age !== null && age < 180) notes.push(`上线仅 ${age} 天，历史较短`);
  if (age === null) notes.push('未记录上线时间，成熟度按 365 天估算');
  if (p.chains.length === 1) notes.push('只部署在一条链上');
  if (p.tvl_usd < 10_000_000) notes.push('TVL 不足 1000 万美元，规模较小');
  if (p.category === null) notes.push('未分类');
  return notes;
}

/** The protocols the board ranks, strongest first, with ranks 1..n. */
export function buildBoard(snapshot: Snapshot, model: ModelConstants = MODEL): BoardRow[] {
  const index = bySlug(snapshot.protocols);
  const chosen = new Map<string, SnapshotProtocol>();
  // The watchlist is the floor: every slug, even one the snapshot no longer carries.
  for (const slug of snapshot.watchlist) {
    const p = index.get(slug);
    if (p !== undefined) chosen.set(slug, p);
  }
  // The early radar: every rankable pre-token protocol below the watchlist floor,
  // by TVL. Never a replacement for a watchlist row: a chosen protocol stays chosen.
  const early = snapshot.protocols
    .filter((p) => !chosen.has(p.slug) && isRankable(p) && p.tvl_usd < snapshot.floor_usd)
    .sort((a, b) => b.tvl_usd - a.tvl_usd || (a.slug < b.slug ? -1 : a.slug > b.slug ? 1 : 0));
  for (const p of early) chosen.set(p.slug, p);

  const scored = [...chosen.values()].map((p) => {
    const v = impliedValue(p, snapshot.as_of, model);
    return { p, ...v };
  });
  scored.sort((a, b) => b.implied - a.implied || (a.p.slug < b.p.slug ? -1 : a.p.slug > b.p.slug ? 1 : 0));
  return scored.map((s, i) => {
    const plan = farmPlan(s.p, s.age, s.implied);
    const readiness = readinessScore(s.p.tvl_usd, s.growthMult, s.maturityMult, s.p.chains.length);
    return {
      rank: i + 1,
      slug: s.p.slug,
      name: s.p.name,
      category: s.p.category,
      chains: s.p.chains,
      tvl_usd: s.p.tvl_usd,
      change_7d: s.p.change_7d,
      mcap_usd: s.p.mcap_usd,
      listed_at: s.p.listed_at,
      gecko_id: s.p.gecko_id,
      symbol: s.p.symbol,
      token_status: 'pre-token',
      age_days: s.age,
      implied_value_usd: s.implied,
      model: {
        size_multiple: s.sizeMult,
        growth_pct: s.growthPct,
        growth_multiplier: round4(s.growthMult),
        maturity_multiplier: round4(s.maturityMult),
        age_days: s.age,
      },
      readiness_score: readiness,
      farm_gas_usd: plan.gasUsd,
      farm_capital_usd: plan.capitalUsd,
      farm_hold_days: plan.holdDays,
      farm_verdict: plan.verdict,
      farm_steps: plan.steps,
      risks: riskNotes(s.p, s.age),
      watch: snapshot.watchlist.includes(s.p.slug),
    };
  });
}

/** The live-token protocols, by market cap, for the dashboard's Live token view. */
export function liveRows(snapshot: Snapshot): LiveRow[] {
  return snapshot.protocols
    .filter((p) => !isPreToken(p) && p.category !== 'CEX')
    .sort((a, b) => (b.mcap_usd ?? 0) - (a.mcap_usd ?? 0) || b.tvl_usd - a.tvl_usd)
    .slice(0, LIVE_ROWS)
    .map((p) => ({
      slug: p.slug,
      name: p.name,
      category: p.category,
      chains: p.chains,
      tvl_usd: p.tvl_usd,
      mcap_usd: p.mcap_usd,
      change_7d: p.change_7d,
    }));
}

/** A board row's compact form for data.js. */
export function radarRow(row: BoardRow, watch: boolean): RadarRow {
  return {
    rank: row.rank,
    slug: row.slug,
    name: row.name,
    category: row.category,
    chains: row.chains,
    tvl_usd: row.tvl_usd,
    change_7d: row.change_7d,
    mcap_usd: row.mcap_usd,
    listed_at: row.listed_at,
    age_days: row.age_days,
    implied_value_usd: row.implied_value_usd,
    size_multiple: row.model.size_multiple,
    growth_multiplier: row.model.growth_multiplier,
    maturity_multiplier: row.model.maturity_multiplier,
    readiness_score: row.readiness_score,
    farm_gas_usd: row.farm_gas_usd,
    farm_capital_usd: row.farm_capital_usd,
    farm_hold_days: row.farm_hold_days,
    farm_verdict: row.farm_verdict,
    farm_steps: row.farm_steps,
    risks: row.risks,
    watch,
  };
}

/** Everything the dashboard renders, from the snapshot. */
export function buildRadar(
  snapshot: Snapshot,
  model: ModelConstants = MODEL,
  validation: ValidationSummary,
): { board: BoardRow[]; radar: RadarData } {
  const board = buildBoard(snapshot, model);
  const live = liveRows(snapshot);
  const early = board.filter((r) => !snapshot.watchlist.includes(r.slug)).length;
  const radar: RadarData = {
    as_of: snapshot.as_of,
    source: snapshot.source,
    floor_usd: snapshot.floor_usd,
    model,
    model_version: MODEL_VERSION,
    watchlist_size: snapshot.watchlist.length,
    board_size: board.length,
    early_size: early,
    live_size: live.length,
    validation,
    rows: board.map((r) => radarRow(r, snapshot.watchlist.includes(r.slug))),
    live,
  };
  return { board, radar };
}

/** The snapshot out of a file's text, refused unless it is the shape the model scores. */
export function parseSnapshot(text: string): Snapshot {
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    throw new SnapshotError('snapshot.json is not JSON');
  }
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) throw new SnapshotError('snapshot.json is not a JSON object');
  const o = raw as Record<string, unknown>;
  if (typeof o.as_of !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(o.as_of)) throw new SnapshotError('snapshot.json has no as_of date');
  if (typeof o.source !== 'string') throw new SnapshotError('snapshot.json has no source');
  if (typeof o.floor_usd !== 'number' || !Number.isSafeInteger(o.floor_usd) || o.floor_usd <= 0) throw new SnapshotError('snapshot.json has no floor_usd');
  if (!Array.isArray(o.protocols)) throw new SnapshotError('snapshot.json has no protocols array');
  if (!Array.isArray(o.watchlist) || o.watchlist.some((s) => typeof s !== 'string')) throw new SnapshotError('snapshot.json has no watchlist of slugs');
  const protocols = o.protocols.map((v, i) => {
    if (typeof v !== 'object' || v === null || Array.isArray(v)) throw new SnapshotError(`snapshot.json's protocol ${i} is not an object`);
    const p = v as Record<string, unknown>;
    if (typeof p.slug !== 'string' || typeof p.name !== 'string' || typeof p.tvl_usd !== 'number' || !Number.isFinite(p.tvl_usd)) {
      throw new SnapshotError(`snapshot.json's protocol ${i} lacks a slug, a name or a TVL`);
    }
    return {
      slug: p.slug,
      name: p.name,
      category: typeof p.category === 'string' ? p.category : null,
      chains: Array.isArray(p.chains) ? p.chains.filter((c): c is string => typeof c === 'string') : [],
      tvl_usd: p.tvl_usd,
      change_7d: typeof p.change_7d === 'number' && Number.isFinite(p.change_7d) ? p.change_7d : null,
      mcap_usd: typeof p.mcap_usd === 'number' && Number.isFinite(p.mcap_usd) ? p.mcap_usd : null,
      listed_at: typeof p.listed_at === 'string' ? p.listed_at : null,
      gecko_id: typeof p.gecko_id === 'string' ? p.gecko_id : null,
      symbol: typeof p.symbol === 'string' ? p.symbol : null,
    };
  });
  return {
    as_of: o.as_of,
    source: o.source,
    floor_usd: o.floor_usd,
    protocols,
    watchlist: o.watchlist as string[],
  };
}

/** Why a board is not one the gate will take, or null: coverage, ranks, order, one shared implied value, and farm steps. */
export function boardIssue(board: BoardRow[], snapshot: Snapshot): string | null {
  const slugs = new Set(board.map((r) => r.slug));
  const missing = snapshot.watchlist.filter((s) => !slugs.has(s));
  if (missing.length > 0) return `the board misses ${missing.length} watchlist slug${missing.length === 1 ? '' : 's'}: ${missing.slice(0, 5).join(', ')}`;
  const ranks = board.map((r) => r.rank).sort((a, b) => a - b);
  for (let i = 0; i < ranks.length; i++) if (ranks[i] !== i + 1) return `rank ${i + 1} is ${ranks[i]}`;
  for (let i = 1; i < board.length; i++) if (board[i]!.implied_value_usd > board[i - 1]!.implied_value_usd) return `row ${i + 1} outranks row ${i} on implied value`;
  if (board.length >= 2 && board[0]!.implied_value_usd === board[board.length - 1]!.implied_value_usd) {
    return `all ${board.length} rows share the same implied value $${board[0]!.implied_value_usd}: a board that ranks nothing by value is not a ranking`;
  }
  for (const r of board) {
    const steps = r.farm_steps;
    if (steps.length < 3 || steps.length > 12) return `${r.slug} has ${steps.length} farm steps`;
    for (const s of steps) if (s.length < 20 || s.length > 600) return `${r.slug} has a farm step of ${s.length} characters`;
    if (!Number.isSafeInteger(r.implied_value_usd) || r.implied_value_usd <= 0) return `${r.slug} has implied value ${r.implied_value_usd}`;
  }
  return null;
}

/** A compact data.js: the dashboard's whole dataset as one script, no fetch and no network. */
export function dataScript(radar: RadarData): string {
  return `window.RADAR=${JSON.stringify(radar)};\n`;
}
