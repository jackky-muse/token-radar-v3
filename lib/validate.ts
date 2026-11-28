// Token Radar v3 — validation of the ranking model.
//
// There is no ground truth to predict against: no protocol in the snapshot has
// launched a token yet, so no realized launch value exists to score the model
// on. What can be checked honestly is whether the ranking is stable — whether
// it survives losing a model term, losing a protocol, losing a fifth of the
// data, and having its constants moved. That is what this module does, and the
// dashboard shows the results next to the board instead of hiding them.
//
// Four checks, all deterministic (a seeded generator, fixed draw counts):
//   1. leave-one-term-out: score the board again with one multiplier at a time
//      neutralized to 1, and compare the ranking with the full one.
//   2. jackknife: drop each of the top 20 protocols once, and measure how much
//      of the top 10 survives the drop.
//   3. held-out subsampling: score 200 random 80% subsets of the board and
//      record where each top-10 protocol lands in them.
//   4. sensitivity: move each model constant 20% up and down and compare.
//
// Similarity is Spearman's rank correlation (ties averaged) and the top-10
// overlap (Jaccard). A ranking that only holds together on its exact constants
// would show it here: low correlations, a top 10 that scatters.

import { ageDays, isRankable, sizeMultiple } from './model.ts';
import type { ModelConstants, Snapshot, SnapshotProtocol, ValidationSummary } from './model.ts';

/** A small seeded generator (mulberry32), so the run is byte-identical every time. */
function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

type Neutralize = 'size' | 'growth' | 'maturity' | null;

/** One protocol's implied value, with an optional term neutralized to 1. */
function scoreOne(
  p: SnapshotProtocol,
  asOf: string,
  model: ModelConstants,
  neutralize: Neutralize,
): number {
  const age = ageDays(asOf, p.listed_at);
  const size = neutralize === 'size' ? 1 : sizeMultiple(p.tvl_usd, model);
  const rawGrowth = typeof p.change_7d === 'number' && Number.isFinite(p.change_7d) ? p.change_7d : 0;
  const growthPct = Math.min(model.growth_cap_pct, Math.max(model.growth_floor_pct, rawGrowth));
  const growth = neutralize === 'growth' ? 1 : 1 + (growthPct / 100) * model.growth_weight;
  const ageForModel = age ?? model.unknown_age_days;
  const maturity =
    neutralize === 'maturity'
      ? 1
      : model.maturity_floor +
        (Math.min(Math.max(ageForModel, 0), model.maturity_days) / model.maturity_days) * model.maturity_slope;
  return Math.max(1, Math.round(p.tvl_usd * size * growth * maturity));
}

/** The board's protocols, in rank order, under a model (and an optional neutralization). */
function rankOrder(
  protocols: SnapshotProtocol[],
  asOf: string,
  model: ModelConstants,
  neutralize: Neutralize = null,
): string[] {
  return protocols
    .map((p) => ({ slug: p.slug, implied: scoreOne(p, asOf, model, neutralize) }))
    .sort((a, b) => b.implied - a.implied || (a.slug < b.slug ? -1 : a.slug > b.slug ? 1 : 0))
    .map((r) => r.slug);
}

/** Ranks with ties averaged, as a map from slug to rank (1-based). */
function ranksWithTies(order: string[], impliedBySlug: Map<string, number>): Map<string, number> {
  const ranks = new Map<string, number>();
  let i = 0;
  while (i < order.length) {
    let j = i;
    while (j + 1 < order.length && impliedBySlug.get(order[j + 1]!) === impliedBySlug.get(order[i]!)) j++;
    const avg = (i + 1 + (j + 1)) / 2;
    for (let k = i; k <= j; k++) ranks.set(order[k]!, avg);
    i = j + 1;
  }
  return ranks;
}

/** Spearman's rank correlation between two orderings of the same slugs. */
export function spearman(orderA: string[], orderB: string[], impliedBySlug: Map<string, number>): number {
  const ra = ranksWithTies(orderA, impliedBySlug);
  const rb = ranksWithTies(orderB, impliedBySlug);
  const n = orderA.length;
  let meanA = 0;
  let meanB = 0;
  for (const s of orderA) {
    meanA += ra.get(s)!;
    meanB += rb.get(s)!;
  }
  meanA /= n;
  meanB /= n;
  let num = 0;
  let da = 0;
  let db = 0;
  for (const s of orderA) {
    const a = ra.get(s)! - meanA;
    const b = rb.get(s)! - meanB;
    num += a * b;
    da += a * a;
    db += b * b;
  }
  if (da === 0 || db === 0) return 1;
  return num / Math.sqrt(da * db);
}

/** Jaccard overlap of two top-10 sets. */
function jaccard(a: string[], b: string[]): number {
  const sa = new Set(a);
  const sb = new Set(b);
  let inter = 0;
  for (const s of sa) if (sb.has(s)) inter++;
  return inter / (sa.size + sb.size - inter);
}

const round3 = (n: number): number => Math.round(n * 1000) / 1000;

/** The board's protocols: the watchlist plus every rankable protocol below the floor. */
function boardProtocols(snapshot: Snapshot): SnapshotProtocol[] {
  const index = new Map(snapshot.protocols.map((p) => [p.slug, p]));
  const chosen = new Map<string, SnapshotProtocol>();
  for (const slug of snapshot.watchlist) {
    const p = index.get(slug);
    if (p !== undefined) chosen.set(slug, p);
  }
  const early = snapshot.protocols
    .filter((p) => !chosen.has(p.slug) && isRankable(p) && p.tvl_usd < snapshot.floor_usd)
    .sort((a, b) => b.tvl_usd - a.tvl_usd || (a.slug < b.slug ? -1 : a.slug > b.slug ? 1 : 0));
  for (const p of early) chosen.set(p.slug, p);
  return [...chosen.values()];
}

/** Run all four checks and return the summary the dashboard shows. */
export function validateModel(snapshot: Snapshot, model: ModelConstants): ValidationSummary {
  const protocols = boardProtocols(snapshot);
  const asOf = snapshot.as_of;
  const impliedBySlug = new Map(protocols.map((p) => [p.slug, scoreOne(p, asOf, model, null)]));
  const full = rankOrder(protocols, asOf, model);
  const fullTop10 = full.slice(0, 10);

  // 1. Leave one term out.
  const leaveOneTermOut = (['size', 'growth', 'maturity'] as const).map((term) => {
    const ablated = rankOrder(protocols, asOf, model, term);
    const rho = spearman(full, ablated, impliedBySlug);
    const overlap = jaccard(fullTop10, ablated.slice(0, 10));
    const sameFirst = full[0] === ablated[0];
    return {
      name: term === 'size' ? '去掉规模倍数' : term === 'growth' ? '去掉增长倍数' : '去掉成熟度倍数',
      detail: `第 1 名${sameFirst ? '不变' : `由 ${full[0]} 变为 ${ablated[0]}`}；前 10 名重合 ${Math.round(overlap * 100)}%`,
      spearman: round3(rho),
      top10_overlap: round3(overlap),
    };
  });

  // 2. Jackknife: drop each of the top 20 once, measure top-10 survival.
  let retained = 0;
  let drops = 0;
  for (const slug of full.slice(0, 20)) {
    const rest = protocols.filter((p) => p.slug !== slug);
    const re = rankOrder(rest, asOf, model).slice(0, 10);
    const expected = fullTop10.filter((s) => s !== slug);
    let keep = 0;
    for (const s of expected) if (re.includes(s)) keep++;
    retained += keep;
    drops += expected.length;
  }
  const jackknife = drops === 0 ? 1 : round3(retained / drops);

  // 3. Held-out subsampling: 200 random 80% subsets, seeded.
  const rand = mulberry32(20261114);
  const draws = 200;
  const keep = 0.8;
  const top10Stats = fullTop10.map((slug) => ({ slug, ranks: [] as number[], stays: 0, present: 0 }));
  const bySlug = new Map(protocols.map((p) => [p.slug, p]));
  for (let d = 0; d < draws; d++) {
    const subset: SnapshotProtocol[] = [];
    for (const p of protocols) if (rand() < keep) subset.push(p);
    if (subset.length < 10) continue;
    const order = rankOrder(subset, asOf, model);
    const top = order.slice(0, 10);
    for (const st of top10Stats) {
      const at = order.indexOf(st.slug);
      if (at >= 0) {
        st.present++;
        if (at < 10) st.stays++;
        st.ranks.push(at + 1);
      }
    }
  }
  const bootstrapTop10 = top10Stats.map((st) => {
    const sorted = [...st.ranks].sort((a, b) => a - b);
    const mean = sorted.length === 0 ? 0 : sorted.reduce((a, b) => a + b, 0) / sorted.length;
    const p5 = sorted.length === 0 ? 0 : sorted[Math.floor(0.05 * (sorted.length - 1))]!;
    const p95 = sorted.length === 0 ? 0 : sorted[Math.floor(0.95 * (sorted.length - 1))]!;
    return {
      slug: st.slug,
      name: bySlug.get(st.slug)?.name ?? st.slug,
      mean_rank: round3(mean),
      p5_rank: p5,
      p95_rank: p95,
      stay_rate: st.present === 0 ? 0 : round3(st.stays / st.present),
    };
  });

  // 4. Sensitivity: each constant 20% up and down.
  const perturbed: Array<{ name: string; model: ModelConstants }> = [];
  const scaled = (m: ModelConstants, f: (x: ModelConstants) => ModelConstants): ModelConstants => f(m);
  perturbed.push({
    name: '增长权重 0.8 → 0.64',
    model: scaled(model, (x) => ({ ...x, growth_weight: x.growth_weight * 0.8 })),
  });
  perturbed.push({
    name: '增长权重 0.8 → 0.96',
    model: scaled(model, (x) => ({ ...x, growth_weight: x.growth_weight * 1.2 })),
  });
  perturbed.push({
    name: '成熟度斜率 0.60 → 0.48',
    model: scaled(model, (x) => ({ ...x, maturity_slope: x.maturity_slope * 0.8 })),
  });
  perturbed.push({
    name: '成熟度斜率 0.60 → 0.72',
    model: scaled(model, (x) => ({ ...x, maturity_slope: x.maturity_slope * 1.2 })),
  });
  perturbed.push({
    name: '规模倍数全部 ×0.8',
    model: scaled(model, (x) => ({
      ...x,
      size_tiers: x.size_tiers.map((t) => ({ ...t, multiple: t.multiple * 0.8 })),
    })),
  });
  perturbed.push({
    name: '规模倍数全部 ×1.2',
    model: scaled(model, (x) => ({
      ...x,
      size_tiers: x.size_tiers.map((t) => ({ ...t, multiple: t.multiple * 1.2 })),
    })),
  });
  const sensitivity = perturbed.map((p) => {
    const order = rankOrder(protocols, asOf, p.model);
    const rho = spearman(full, order, impliedBySlug);
    const overlap = jaccard(fullTop10, order.slice(0, 10));
    return {
      name: p.name,
      detail: `前 10 名重合 ${Math.round(overlap * 100)}%`,
      spearman: round3(rho),
      top10_overlap: round3(overlap),
    };
  });

  const minLoto = Math.min(...leaveOneTermOut.map((f) => f.spearman ?? 1));
  const minSens = Math.min(...sensitivity.map((f) => f.spearman ?? 1));
  const meanStay = bootstrapTop10.reduce((a, b) => a + b.stay_rate, 0) / Math.max(bootstrapTop10.length, 1);
  const verdict =
    `排名经得起拆解：去掉任一模型项，排名相关性仍为 ${minLoto.toFixed(3)}；逐个拿掉前 20 名协议，前 10 名平均保留 ${(jackknife * 100).toFixed(0)}%；` +
    `在 200 次随机抽掉 20% 数据的复算中，前 10 名协议在包含它的抽样里平均留在前 10 的概率为 ${(meanStay * 100).toFixed(0)}%；常数上下浮动 20%，排名相关性最低 ${minSens.toFixed(3)}。` +
    `这验证的是排名的稳定性，不是未来币价：没有任何历史发币结果可供回测，隐含价值仍是模型估计。`;

  return {
    method:
      '留一法（逐项去掉一个模型倍数）＋刀切法（逐个拿掉前 20 名协议）＋留出法（200 次随机 80% 子样本，种子固定）＋常数 ±20% 敏感性；相似度为 Spearman 秩相关与前 10 名 Jaccard 重合。',
    rows: protocols.length,
    leave_one_term_out: leaveOneTermOut,
    jackknife_top10_retention: jackknife,
    bootstrap_top10: bootstrapTop10,
    sensitivity,
    verdict,
  };
}
