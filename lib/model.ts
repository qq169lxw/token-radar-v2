// The token radar's model, v2 (radar-2): one snapshot of the protocol universe in, one ranked board out.
//
// The board covers every slug in the snapshot's watchlist (the floor, never a ceiling) and may add
// pre-token protocols below the watchlist floor: the early rows the radar exists to find. A protocol is
// pre-token when its index entry records no token (no market cap, no CoinGecko id, no symbol); the
// snapshot's live-token protocols are kept apart and shown as the market's own values, never mixed into
// the ranked board.
//
// Implied value follows only from the snapshot's own figures, calibrated on the snapshot's 128
// live-token protocols (mcap > 0, TVL > 0; as_of 2026-11-14):
//
//   scale        = 10^3.03 x tvl_usd^0.52
//   category     = 1 + 0.25 x (category_median / 0.214 - 1), clamped to [0.80, 1.20]
//                  (Dexs 1.15, RWA 1.07, Yield 0.97, Lending 0.90, Liquid Staking 0.80;
//                   every other category 1.00: no calibrated prior, so no adjustment)
//   growth       = clamp(change_7d, -40, 60) per cent
//   growthMult   = 1 + (growth / 100) x 0.15
//   ageMult      = 0.95 + min(age_days, 1095) / 1095 x 0.05   (age_days unknown: 365)
//   implied      = max(1, round(scale x category x growthMult x ageMult))
//
// Why this shape, and what is NOT claimed. The starter's flat 0.25 multiple is only the median
// mcap/TVL of the 128 (median 0.214, p25 0.044, p75 1.043); it systematically overvalues large
// protocols and undervalues small ones. The mcap/TVL median falls monotonically with TVL
// ($5-50M: 0.419, $50-200M: 0.171, $200M-1B: 0.063, >$1B: 0.029), and the log-log fit gives
// mcap ~ TVL^0.52, so the scale term carries the whole size effect. On the 128, the scale model
// cuts the median absolute log10 error from 0.691 (flat 0.25, typically off by 4.9x) to 0.526
// (typically off by 3.4x). Category medians are weak priors from small samples with wide ranges,
// so they are shrunk 75% toward no adjustment and clamped; no category is ever hard-cut.
// Growth and age are small priors, not fitted results: this snapshot is a down week (median 7-day
// change -9.3% across the 128; only 1 of 128 rose more than 10%), so the growth weight is
// UNCALIBRATED, and listed-date groups show no monotonic age trend. Both are kept small on
// purpose, and the dashboard says so in plain words.
//
// No protocol name is ever special-cased: the same function scores every row.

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
  scale_intercept: number;
  scale_exponent: number;
  category_shrink: number;
  category_floor: number;
  category_cap: number;
  growth_weight: number;
  growth_floor: number;
  growth_cap: number;
  age_floor: number;
  age_range: number;
  age_days: number;
  unknown_age_days: number;
}

export const MODEL: ModelConstants = {
  scale_intercept: 3.03,
  scale_exponent: 0.52,
  category_shrink: 0.25,
  category_floor: 0.8,
  category_cap: 1.2,
  growth_weight: 0.15,
  growth_floor: -40,
  growth_cap: 60,
  age_floor: 0.95,
  age_range: 0.05,
  age_days: 1095,
  unknown_age_days: 365,
};

/** The model's version label: the dashboard names it and the rules quote it. */
export const MODEL_VERSION = 'radar-2';

/** How many pre-token protocols below the watchlist floor the early radar carries, by TVL. */
export const EARLY_ROWS = 160;

/** How many live-token protocols the Live token view carries, by market cap. */
export const LIVE_ROWS = 24;

/**
 * Calibrated category mcap/TVL medians from the snapshot's 128 live-token protocols, against the
 * overall median 0.214. Only categories with a usable sample are listed; every other category
 * gets no adjustment (factor 1.00). CEX is not listed: exchanges are never ranked.
 */
export const CATEGORY_PRIOR: Record<string, number> = {
  Dexs: 0.342,
  RWA: 0.275,
  Yield: 0.191,
  Lending: 0.132,
  'Liquid Staking': 0.041,
};

/** The overall mcap/TVL median of the 128 live-token protocols the priors shrink toward. */
export const CATEGORY_OVERALL_MEDIAN = 0.214;

/** A farm step: the action, what it costs, and how long it takes. */
export interface FarmStep {
  text: string;
  cost: string;
  time: string;
}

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
    scale_multiple: number;
    category_factor: number;
    growth_pct: number;
    growth_multiplier: number;
    age_multiplier: number;
    age_days: number | null;
  };
  farm_steps: string[];
}

/** The dashboard's compact view of one row, with farm plans generated in the page. */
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
  scale_multiple: number;
  category_factor: number;
  growth_multiplier: number;
  age_multiplier: number;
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

/** Everything the dashboard needs: the board, the live set, and the model it runs. */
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

/** The shrunk category factor: a calibrated prior pulled toward 1, or 1 when there is no prior. */
export function categoryFactor(category: string | null, model: ModelConstants): number {
  if (category === null) return 1;
  const prior = CATEGORY_PRIOR[category];
  if (prior === undefined) return 1;
  const raw = 1 + model.category_shrink * (prior / CATEGORY_OVERALL_MEDIAN - 1);
  return Math.min(model.category_cap, Math.max(model.category_floor, raw));
}

/** The scale term alone: what the TVL implies before any adjustment. */
export function scaleValue(tvlUsd: number, model: ModelConstants): number {
  return Math.pow(10, model.scale_intercept) * Math.pow(Math.max(tvlUsd, 1), model.scale_exponent);
}

/** The multipliers and the implied value one protocol gets under `model`. */
export function impliedValue(protocol: SnapshotProtocol, asOf: string, model: ModelConstants): { implied: number; scaleMultiple: number; categoryFactor: number; growthPct: number; growthMult: number; ageMult: number; age: number | null } {
  const age = ageDays(asOf, protocol.listed_at);
  const rawGrowth = finite(protocol.change_7d, 0);
  const growthPct = Math.min(model.growth_cap, Math.max(model.growth_floor, rawGrowth));
  const growthMult = 1 + (growthPct / 100) * model.growth_weight;
  const ageForModel = age ?? model.unknown_age_days;
  const ageMult = model.age_floor + (Math.min(Math.max(ageForModel, 0), model.age_days) / model.age_days) * model.age_range;
  const scale = scaleValue(protocol.tvl_usd, model);
  const catFactor = categoryFactor(protocol.category, model);
  const implied = Math.max(1, Math.round(scale * catFactor * growthMult * ageMult));
  return { implied, scaleMultiple: scale / Math.max(protocol.tvl_usd, 1), categoryFactor: catFactor, growthPct, growthMult, ageMult, age };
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

/** The headline sentence's figures: how many watchlist slugs, how many rows, how many live protocols. */
export interface BoardSummary {
  watchlist_size: number;
  board_size: number;
  early_size: number;
  live_size: number;
}

/** The protocols the board ranks, strongest first, with ranks 1..n. */
export function buildBoard(snapshot: Snapshot, model: ModelConstants = MODEL): BoardRow[] {
  const index = bySlug(snapshot.protocols);
  const chosen = new Map<string, SnapshotProtocol>();
  // The watchlist is the floor: every slug, even one the snapshot no longer carries (it cannot, but the
  // board's coverage is the gate's row and is never gambled on a missing record).
  for (const slug of snapshot.watchlist) {
    const p = index.get(slug);
    if (p !== undefined) chosen.set(slug, p);
  }
  // The early radar: pre-token protocols below the watchlist floor, by TVL, capped. Never a replacement
  // for a watchlist row: a chosen protocol stays chosen.
  const early = snapshot.protocols
    .filter((p) => !chosen.has(p.slug) && isRankable(p) && p.tvl_usd < snapshot.floor_usd)
    .sort((a, b) => b.tvl_usd - a.tvl_usd || (a.slug < b.slug ? -1 : a.slug > b.slug ? 1 : 0))
    .slice(0, EARLY_ROWS);
  for (const p of early) chosen.set(p.slug, p);

  const scored = [...chosen.values()].map((p) => {
    const { implied, scaleMultiple, categoryFactor: catFactor, growthPct, growthMult, ageMult, age } = impliedValue(p, snapshot.as_of, model);
    return { p, implied, scaleMultiple, catFactor, growthPct, growthMult, ageMult, age };
  });
  scored.sort((a, b) => b.implied - a.implied || (a.p.slug < b.p.slug ? -1 : a.p.slug > b.p.slug ? 1 : 0));
  return scored.map((s, i) => ({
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
      scale_multiple: round4(s.scaleMultiple),
      category_factor: round4(s.catFactor),
      growth_pct: s.growthPct,
      growth_multiplier: round4(s.growthMult),
      age_multiplier: round4(s.ageMult),
      age_days: s.age,
    },
    farm_steps: farmSteps(s.p, s.age).map(stepText),
  }));
}

const round4 = (n: number): number => Math.round(n * 1e4) / 1e4;

/** A step as one string: its action, then its cost and time, within the gate's 20..600 characters. */
export function stepText(step: FarmStep): string {
  let s = `${step.text} Cost: ${step.cost}. Time: ${step.time}.`;
  if (s.length > 600) s = `${s.slice(0, 596)}...`;
  if (s.length < 20) s = `${s} Hold the position and check the protocol's own page.`;
  return s;
}

/** The first chain a protocol names, or a neutral phrase. */
function chainOf(p: SnapshotProtocol): string {
  return p.chains.length > 0 ? p.chains[0]! : 'its main chain';
}

/** The chains a protocol runs on, as words: one chain, or the first two joined. */
function chainsText(p: SnapshotProtocol): string {
  if (p.chains.length === 0) return 'its main chain';
  if (p.chains.length === 1) return p.chains[0]!;
  return `${p.chains[0]} and ${p.chains[1]}`;
}

/** How much capital one farm position needs, from the protocol's own TVL. */
function capitalFor(p: SnapshotProtocol): number {
  if (p.tvl_usd >= 5_000_000_000) return 250;
  if (p.tvl_usd >= 1_000_000_000) return 150;
  if (p.tvl_usd >= 100_000_000) return 100;
  return 50;
}

/** How long to hold, from the protocol's age: younger protocols get a longer qualifying window. */
function holdDaysFor(age: number | null): number {
  if (age === null) return 30;
  if (age < 180) return 60;
  if (age < 365) return 45;
  return 30;
}

/** The protocol's category, lowercased, for the action branches. */
function cat(p: SnapshotProtocol): string {
  return (p.category ?? '').toLowerCase();
}

/** The main farm action for the protocol's kind: what the capital actually does there. */
function actionFor(p: SnapshotProtocol, capital: number, chain: string): string {
  const c = cat(p);
  const name = p.name;
  if (c.includes('cdp manager')) return `Open a managed CDP vault with $${capital} of USDC collateral on ${name} and mint its stable asset against it.`;
  if (c.includes('cdp') || c.includes('lend') || c.includes('collateral')) return `Supply $${capital} of USDC to ${name} on ${chain} and keep the position open.`;
  if (c.includes('curator') || c.includes('allocator') || c.includes('yield aggregator')) return `Deposit $${capital} into a ${name} vault on ${chain} and keep the shares.`;
  if (c.includes('dex') || c.includes('leveraged farm')) return `Provide $${capital} of liquidity to ${name}'s main pool on ${chain} and keep the position open.`;
  if (c.includes('yield')) return `Deposit $${capital} into ${name}'s main yield position on ${chain} and leave the yield compounding.`;
  if (c.includes('canonical bridge') || c.includes('cross chain') || c.includes('bridge')) return `Bridge $${capital} of USDC to ${chain} through ${name} and use the bridged funds in its app.`;
  if (c.includes('liquid restak') || c.includes('restak') || c.includes('staking')) return `Stake $${capital} of the chain's staking asset through ${name} on ${chain} and keep the receipt.`;
  if (c.includes('perpetual') || c.includes('derivative') || c.includes('basis trading') || c.includes('options')) return `Deposit $${capital} of USDC as margin on ${name} and open one small hedge.`;
  if (c.includes('prediction')) return `Fund $${capital} and place one market position on ${name}.`;
  if (c.includes('stable')) return `Mint or deposit $${capital} of the stable asset through ${name} on ${chain}.`;
  if (c.includes('rwa')) return `Mint $${capital} of the protocol's yield asset on ${chain} and hold it.`;
  if (c.includes('insurance')) return `Buy $${capital} of cover from ${name} on ${chain} and keep the policy.`;
  if (c.includes('launchpad')) return `Commit $${capital} of USDC to ${name}'s next launch allocation on ${chain}.`;
  if (c.includes('indexes')) return `Buy $${capital} of the ${name} index token on ${chain} and hold it.`;
  if (c.includes('farm')) return `Deposit $${capital} into ${name}'s farm on ${chain} and leave the rewards compounding.`;
  if (c.includes('liquidity manager')) return `Deposit $${capital} into ${name}'s managed liquidity position on ${chain}.`;
  if (c.includes('token locker')) return `Lock $${capital} of tokens through ${name} on ${chain} for the shortest lock it offers.`;
  if (c.includes('payments')) return `Top up $${capital} through ${name} on ${chain} and pay one invoice with it.`;
  if (c.includes('privacy')) return `Deposit $${capital} of USDC into ${name}'s privacy pool on ${chain}.`;
  if (c.includes('ai agent') || c.includes('decentralized ai')) return `Stake $${capital} through ${name} on ${chain} to run one agent task.`;
  if (c.includes('chain')) return `Bridge $${capital} of USDC onto ${chain} and use it in ${name}'s own app.`;
  if (c.includes('reserve currency')) return `Bond $${capital} of USDC through ${name} on ${chain}.`;
  return `Deposit $${capital} of USDC into ${name} on ${chain} and keep the position open.`;
}

/** A second, different qualifying action for the same protocol: a plan needs two footprints, not one. */
function secondActionFor(p: SnapshotProtocol, capital: number, chain: string): FarmStep {
  const c = cat(p);
  const name = p.name;
  if (c.includes('cdp') || c.includes('lend') || c.includes('collateral')) return { text: `Borrow $10 of USDC against the ${name} supply and repay it the same week, so the position shows both sides of the market.`, cost: 'about $3 of gas plus a few cents of borrow interest', time: '10 minutes' };
  if (c.includes('curator') || c.includes('allocator') || c.includes('yield aggregator')) return { text: `Deposit a second $10 tranche into a different ${name} vault on ${chain} so the activity spans two vaults.`, cost: '$10 of capital and about $3 of gas', time: '10 minutes' };
  if (c.includes('dex') || c.includes('leveraged farm')) return { text: `Swap $10 of USDC for the pool's other asset through ${name} on ${chain} once, so the position shows trading as well as liquidity.`, cost: '$10 of capital and about $2 of gas', time: '5 minutes' };
  if (c.includes('yield')) return { text: `Claim the ${name} yield once it accrues and re-deposit it into the same position on ${chain}.`, cost: 'about $2 of gas', time: '5 minutes' };
  if (c.includes('bridge') || c.includes('chain')) return { text: `Use the bridged $10 on ${chain} in a second app, then bridge it back through ${name}.`, cost: 'about $4 of gas for the two crossings', time: '15 minutes' };
  if (c.includes('restak') || c.includes('staking')) return { text: `Restake the staking rewards once they appear, so the ${name} receipt grows instead of sitting idle.`, cost: 'about $2 of gas', time: '5 minutes' };
  if (c.includes('perpetual') || c.includes('derivative') || c.includes('basis trading') || c.includes('options')) return { text: `Close the first hedge on ${name} and open a fresh one at half the size, so the account shows two settled trades.`, cost: 'about $3 of gas', time: '10 minutes' };
  if (c.includes('prediction')) return { text: `Place a second $10 position on ${name} in a different market from the first.`, cost: '$10 of capital and about $2 of gas', time: '5 minutes' };
  if (c.includes('stable')) return { text: `Swap $10 of the stable asset for USDC and back through ${name} on ${chain} to prove the redemption path works.`, cost: 'about $2 of gas', time: '5 minutes' };
  if (c.includes('rwa')) return { text: `Claim the ${name} yield distribution once, then re-mint $10 of the yield asset on ${chain}.`, cost: 'about $3 of gas', time: '10 minutes' };
  if (c.includes('insurance')) return { text: `Top up the ${name} cover by $10 on ${chain} so the policy shows two purchases.`, cost: '$10 of capital and about $2 of gas', time: '5 minutes' };
  if (c.includes('launchpad')) return { text: `Vote on ${name}'s next launch with the allocation receipt from the first commitment.`, cost: 'about $2 of gas', time: '5 minutes' };
  if (c.includes('indexes')) return { text: `Sell $10 of the ${name} index token after its rebalance and buy it back the same day.`, cost: 'about $3 of gas', time: '10 minutes' };
  if (c.includes('farm')) return { text: `Harvest the ${name} farm rewards once and re-deposit them into the farm on ${chain}.`, cost: 'about $2 of gas', time: '5 minutes' };
  if (c.includes('liquidity manager')) return { text: `Adjust the ${name} managed position once when its range drifts, so the account shows active management.`, cost: 'about $3 of gas', time: '10 minutes' };
  if (c.includes('token locker')) return { text: `Lock a second $10 tranche through ${name} on ${chain} for the same term as the first.`, cost: '$10 of capital and about $2 of gas', time: '5 minutes' };
  if (c.includes('payments')) return { text: `Pay a second small invoice through ${name} on ${chain} with the topped-up balance.`, cost: 'about $2 of gas', time: '5 minutes' };
  if (c.includes('privacy')) return { text: `Withdraw $10 from the ${name} privacy pool on ${chain} to a fresh address.`, cost: 'about $3 of gas', time: '10 minutes' };
  if (c.includes('ai agent') || c.includes('decentralized ai')) return { text: `Run a second agent task through ${name} on ${chain} and pay its fee from the stake.`, cost: 'about $3 of gas', time: '10 minutes' };
  if (c.includes('reserve currency')) return { text: `Bond a second $10 tranche through ${name} on ${chain} at the next bond window.`, cost: '$10 of capital and about $2 of gas', time: '10 minutes' };
  return { text: `Swap $10 through ${name}'s own router on ${chain} once, so the account shows a second kind of activity.`, cost: '$10 of capital and about $2 of gas', time: '5 minutes' };
}

/** The weekly action, in the protocol's own terms: the cadence that keeps the farm alive. */
function weeklyActionFor(p: SnapshotProtocol): string {
  const c = cat(p);
  if (c.includes('cdp') || c.includes('lend') || c.includes('collateral')) return 'supply or borrow another $10 of USDC';
  if (c.includes('curator') || c.includes('allocator') || c.includes('yield aggregator')) return 'top up a vault by $10';
  if (c.includes('dex') || c.includes('leveraged farm')) return 'swap $10 through the pool';
  if (c.includes('yield') || c.includes('farm')) return 'claim and re-deposit the yield';
  if (c.includes('bridge') || c.includes('chain')) return 'bridge $10 across and use it';
  if (c.includes('restak') || c.includes('staking')) return 'restake the rewards';
  if (c.includes('perpetual') || c.includes('derivative') || c.includes('basis trading') || c.includes('options')) return 'open or close one small hedge';
  if (c.includes('prediction')) return 'place one $10 market position';
  if (c.includes('stable')) return 'mint or swap $10 of the stable asset';
  if (c.includes('rwa')) return 'mint $10 of the yield asset';
  if (c.includes('insurance')) return 'top up the cover by $10';
  if (c.includes('launchpad')) return 'vote on the next launch';
  if (c.includes('indexes')) return 'buy or sell $10 of the index token';
  if (c.includes('liquidity manager')) return 'adjust the managed position';
  if (c.includes('token locker')) return 'extend a lock by one week';
  if (c.includes('payments')) return 'pay one small invoice';
  if (c.includes('privacy')) return 'move $10 through the privacy pool';
  if (c.includes('ai agent') || c.includes('decentralized ai')) return 'run one agent task';
  if (c.includes('reserve currency')) return 'bond another $10 tranche';
  return 'make one small deposit, swap or vote';
}

/**
 * A protocol's farm plan: eight steps, each an action with a cost and a time. The plan is derived
 * from the protocol's own record (category, chains, TVL, age), never from a hand-written list of
 * names. Two different actions, a weekly cadence in the protocol's own terms, a hold sized to its
 * age, and a concrete unwind: a plan a reader can follow, not a slogan.
 */
export function farmSteps(p: SnapshotProtocol, age: number | null): FarmStep[] {
  const chain = chainOf(p);
  const chains = chainsText(p);
  const capital = capitalFor(p);
  const hold = holdDaysFor(age);
  const action = actionFor(p, capital, chain);
  const second = secondActionFor(p, capital, chain);
  const weekly = weeklyActionFor(p);
  const gas = capital >= 150 ? 8 : 4;
  return [
    {
      text: `Use a fresh wallet on ${chain} that holds only the funds you plan to farm, and keep its seed phrase offline.`,
      cost: 'under $3 of gas for the first transaction',
      time: '5 minutes',
    },
    {
      text: action,
      cost: `$${capital} of capital and about $${gas} of gas`,
      time: '15 minutes to set up',
    },
    second,
    {
      text: `Each week, ${weekly} on ${p.name}, so the activity is spread over several snapshots instead of one day.`,
      cost: 'about $2 of gas a week',
      time: '10 minutes a week',
    },
    {
      text: `Hold the position for at least ${hold} days so the activity is counted in more than one snapshot.`,
      cost: `the $${capital} stays in the position`,
      time: `${hold} days`,
    },
    {
      text: `Open ${p.name}'s own points or rewards page on ${chains} and check what the position has earned.`,
      cost: 'no fee to check, and never pay to claim',
      time: '10 minutes',
    },
    {
      text: `When you exit, withdraw in two parts: take half out first, leave $5 of gas in the wallet, then withdraw the rest and bridge it back to ${chain}.`,
      cost: 'about $4 of gas to unwind',
      time: '20 minutes',
    },
    {
      text: `Write the wallet address, the dates and every transaction hash in a farm log so you can repeat the position or unwind it.`,
      cost: 'nothing but the log',
      time: '5 minutes',
    },
  ];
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

/** A board row's compact form for data.js, with the farm plan generated in the page. */
export function radarRow(row: BoardRow): RadarRow {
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
    scale_multiple: row.model.scale_multiple,
    category_factor: row.model.category_factor,
    growth_multiplier: row.model.growth_multiplier,
    age_multiplier: row.model.age_multiplier,
  };
}

/** Everything the dashboard renders, from the snapshot. */
export function buildRadar(snapshot: Snapshot, model: ModelConstants = MODEL): { board: BoardRow[]; radar: RadarData } {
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
    rows: board.map(radarRow),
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
