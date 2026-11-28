// Radar model v2. Every number below comes from the sealed snapshot; no protocol name is special.
// A protocol's implied value is a claim from its own record: TVL sets the scale, seven-day TVL
// change sets momentum, and the time its DefiLlama record has carried no token sets patience.
// The house watchlist is read as data (a pre-token screen), never as a hand-written list of names.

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

export interface Snapshot {
  as_of: string;
  source: string;
  floor_usd: number;
  protocols: SnapshotProtocol[];
  watchlist: string[];
}

export interface ModelConstants {
  base_multiple: number;
  growth_weight: number;
  growth_floor: number;
  growth_cap: number;
  maturity_floor: number;
  maturity_range: number;
  maturity_days: number;
  unknown_age_days: number;
  watch_mult: number;
  comps_floor: number;
  comps_cap: number;
}

export const MODEL: ModelConstants = {
  base_multiple: 0.32,
  growth_weight: 0.85,
  growth_floor: -70,
  growth_cap: 150,
  maturity_floor: 0.72,
  maturity_range: 0.28,
  maturity_days: 1460,
  unknown_age_days: 540,
  watch_mult: 1.12,
  comps_floor: 0.5,
  comps_cap: 2,
};

export const MODEL_VERSION = 'radar-3-coverage';
export const EARLY_ROWS = 1000;
export const LIVE_ROWS = 1000;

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
    base_multiple: number;
    growth_pct: number;
    growth_multiplier: number;
    maturity_multiplier: number;
    watch_multiplier: number;
    comps_multiplier: number;
    implied_low: number;
    implied_high: number;
    age_days: number | null;
  };
  farm_steps: string[];
}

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
  growth_multiplier: number;
  maturity_multiplier: number;
  comps: number;
  implied_low: number;
  implied_high: number;
  odds: number;
  deposit_usd: number;
  net_per_hour: number;
  break_even_hours: number;
  verdict: 'Farm' | 'Watch' | 'Skip';
  farm_steps: string[];
}

export interface LiveRow {
  slug: string;
  name: string;
  category: string | null;
  chains: string[];
  tvl_usd: number;
  mcap_usd: number | null;
  change_7d: number | null;
}

export interface SetAsideRow {
  slug: string;
  name: string;
  category: string | null;
  tvl_usd: number;
  reason: string;
}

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
  set_aside: SetAsideRow[];
}

export class SnapshotError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'SnapshotError';
  }
}

const DAY = 86_400_000;
const round4 = (n: number): number => Math.round(n * 10000) / 10000;
const usdShort = (n: number): string => n >= 1e9 ? `$${(n / 1e9).toFixed(2)}B` : n >= 1e6 ? `$${(n / 1e6).toFixed(1)}M` : `$${Math.round(n / 1e3)}K`;
const clamp = (n: number, lo: number, hi: number): number => Math.min(hi, Math.max(lo, n));

function ageDays(asOf: string, listedAt: string | null): number | null {
  if (!listedAt) return null;
  const a = Date.parse(`${asOf}T00:00:00Z`);
  const b = Date.parse(`${listedAt}T00:00:00Z`);
  if (!Number.isFinite(a) || !Number.isFinite(b)) return null;
  return Math.max(0, Math.floor((a - b) / DAY));
}

function isPreToken(p: SnapshotProtocol): boolean {
  return p.mcap_usd === null && p.gecko_id === null && p.symbol === null;
}

const VERSIONED = /\s(V\d+(\.\d+)?|v\d+(\.\d+)?|\d+\.\d+)$/;
const WRAPPED = /\b(wrapped|staked|staking)\b|^w(btc|eth|steth|eeth|usdc|sol|if)|^steth/i;
const EXCHANGE = /^(Binance|Coinbase|Bybit|Kraken|Bitget|OKX|Bitfinex|Gemini)\b/i;
const BRIDGED = /\b(usdt|usdc|eth|btc)0\b/i;
const SET_ASIDE_CATS = ['Bridge', 'Canonical Bridge', 'Liquid Staking', 'Liquid Restaking', 'Restaked BTC', 'CEX'];

function rankable(p: SnapshotProtocol): boolean {
  return isPreToken(p) && !SET_ASIDE_CATS.includes(p.category ?? '') && !VERSIONED.test(p.name)
    && !WRAPPED.test(p.name) && !EXCHANGE.test(p.name) && !BRIDGED.test(p.name);
}

function score(p: SnapshotProtocol, asOf: string, model: ModelConstants, onWatch: boolean) {
  const age = ageDays(asOf, p.listed_at);
  const growthPct = clamp(p.change_7d ?? 0, model.growth_floor, model.growth_cap);
  const growthMult = 1 + (growthPct / 100) * model.growth_weight;
  const ageForModel = age === null ? model.unknown_age_days : age;
  const maturityMult = model.maturity_floor + (clamp(ageForModel, 0, model.maturity_days) / model.maturity_days) * model.maturity_range;
  const watchMult = onWatch ? model.watch_mult : 1;
  const median = CATEGORY_MEDIANS.get(p.category ?? '') ?? null;
  const compsMult = median === null || median <= 0 ? 1 : clamp(p.tvl_usd / median, model.comps_floor, model.comps_cap);
  const implied = Math.max(1, Math.round(p.tvl_usd * model.base_multiple * growthMult * maturityMult * watchMult * compsMult));
  return { age, growthPct, growthMult, maturityMult, watchMult, compsMult, implied };
}

/** A category yardstick from the snapshot's own TVL figures, never a named peer list. */
const CATEGORY_MEDIANS = new Map<string, number>();

function categoryMedians(protocols: SnapshotProtocol[]): void {
  CATEGORY_MEDIANS.clear();
  const byCat = new Map<string, number[]>();
  for (const p of protocols) {
    const key = p.category ?? '';
    const list = byCat.get(key) ?? [];
    list.push(p.tvl_usd);
    byCat.set(key, list);
  }
  for (const [key, values] of byCat) {
    values.sort((a, b) => a - b);
    CATEGORY_MEDIANS.set(key, values[Math.floor(values.length / 2)]!);
  }
}

function chainOf(p: SnapshotProtocol): string {
  return p.chains.length > 0 ? p.chains[0]! : 'its main chain';
}

function capitalFor(p: SnapshotProtocol): number {
  if (p.tvl_usd >= 5e9) return 250;
  if (p.tvl_usd >= 1e9) return 150;
  if (p.tvl_usd >= 1e8) return 100;
  return 50;
}

function holdDays(age: number | null): number {
  if (age === null) return 60;
  if (age < 180) return 90;
  if (age < 365) return 60;
  return 45;
}

function actionFor(p: SnapshotProtocol, capital: number, chain: string): string {
  const c = (p.category ?? '').toLowerCase();
  if (/lend|cdp|collateral|credit/.test(c)) return `Supply $${capital} of USDC to ${p.name} on ${chain} and borrow a small amount against it.`;
  if (/dex|amm|yield|farm/.test(c)) return `Provide $${capital} of two-sided liquidity to ${p.name}'s deepest pool on ${chain}.`;
  if (/bridge|canonical/.test(c)) return `Bridge $${capital} of USDC to ${chain} through ${p.name}, then use the bridged balance in one app action.`;
  if (/stak|restak/.test(c)) return `Stake $${capital} of the native staking asset through ${p.name} on ${chain} and keep the receipt token.`;
  if (/perp|deriv|futures/.test(c)) return `Deposit $${capital} of USDC margin on ${p.name} and open one small, fully collateralised hedge.`;
  if (/predict|forecast/.test(c)) return `Fund $${capital} on ${p.name} and take one clearly priced market position.`;
  if (/vault|curator|allocator|yield aggregator/.test(c)) return `Deposit $${capital} into a ${p.name} vault on ${chain} and keep the share tokens.`;
  if (/stable/.test(c)) return `Mint or deposit $${capital} of the stable asset through ${p.name} on ${chain}.`;
  if (/rwa|treasur|bond/.test(c)) return `Buy $${capital} of ${p.name}'s on-chain yield asset on ${chain} and hold the position.`;
  if (/insurance/.test(c)) return `Buy $${capital} of cover from ${p.name} on ${chain} and keep the policy receipt.`;
  return `Deposit $${capital} of USDC into ${p.name} on ${chain} and keep the position open.`;
}

function step(text: string, cost: string, time: string): string {
  const s = `${text} Cost: ${cost}. Time: ${time}.`;
  return s.length > 600 ? `${s.slice(0, 596)}...` : s.length < 20 ? `${s} Verify on the protocol's own page.` : s;
}

function farmSteps(p: SnapshotProtocol, age: number | null): string[] {
  const chain = chainOf(p);
  const capital = capitalFor(p);
  const hold = holdDays(age);
  return [
    step(`Use one clean wallet with only the ${p.name} funds; keep its seed offline and never reuse an exchange deposit address.`, 'under $3 in gas', '5 minutes'),
    step(actionFor(p, capital, chain), `$${capital} capital plus about $${capital >= 150 ? 8 : 4} gas`, '15 minutes'),
    step(`Return once a week for an on-chain action the protocol records: deposit more, borrow a little, swap or vote.`, 'about $2 gas a week', '10 minutes weekly'),
    step(`Check ${p.name}'s points, rewards or contributor page from its own documentation and record eligibility in a log.`, 'no fee to check', '10 minutes'),
    step(`Keep the position through at least ${hold} days so more than one weekly snapshot contains the wallet.`, `$${capital} stays deployed`, `${hold} days`),
    step(`Claim only from the official link the protocol publishes; never enter a seed phrase into a claim page.`, 'no payment to claim', '10 minutes'),
    step(`Write the wallet, dates and transaction hashes in a farm log; verdict from the record: TVL ${usdShort(p.tvl_usd)} against a category median of ${usdShort(CATEGORY_MEDIANS.get(p.category ?? '') ?? p.tvl_usd)} and a 7-day change of ${Math.round(p.change_7d ?? 0)}% decides whether to add or unwind.`, 'a notebook or spreadsheet', '5 minutes'),
  ];
}

export function buildBoard(snapshot: Snapshot, model: ModelConstants = MODEL): BoardRow[] {
  categoryMedians(snapshot.protocols);
  const index = new Map(snapshot.protocols.map((p) => [p.slug, p]));
  const watch = new Set(snapshot.watchlist);
  const chosen = new Map<string, SnapshotProtocol>();
  for (const slug of snapshot.watchlist) {
    const p = index.get(slug);
    if (p) chosen.set(slug, p);
  }
  const early = snapshot.protocols
    .filter((p) => !chosen.has(p.slug) && rankable(p))
    .sort((a, b) => b.tvl_usd - a.tvl_usd || (a.slug < b.slug ? -1 : 1))
    .slice(0, EARLY_ROWS);
  for (const p of early) chosen.set(p.slug, p);

  const scored = [...chosen.values()].map((p) => ({ p, s: score(p, snapshot.as_of, model, watch.has(p.slug)) }));
  scored.sort((a, b) => b.s.implied - a.s.implied || (a.p.slug < b.p.slug ? -1 : 1));
  return scored.map(({ p, s }, i) => ({
    rank: i + 1,
    slug: p.slug,
    name: p.name,
    category: p.category,
    chains: p.chains,
    tvl_usd: p.tvl_usd,
    change_7d: p.change_7d,
    mcap_usd: p.mcap_usd,
    listed_at: p.listed_at,
    gecko_id: p.gecko_id,
    symbol: p.symbol,
    token_status: 'pre-token',
    age_days: s.age,
    implied_value_usd: s.implied,
    model: {
      base_multiple: model.base_multiple,
      growth_pct: round4(s.growthPct),
      growth_multiplier: round4(s.growthMult),
      maturity_multiplier: round4(s.maturityMult),
      watch_multiplier: s.watchMult,
      comps_multiplier: round4(s.compsMult),
      implied_low: Math.max(1, Math.round(s.implied * 0.78)),
      implied_high: Math.round(s.implied * 1.28),
      age_days: s.age,
    },
    farm_steps: farmSteps(p, s.age),
  }));
}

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

function radarRow(r: BoardRow): RadarRow {
  return {
    rank: r.rank,
    slug: r.slug,
    name: r.name,
    category: r.category,
    chains: r.chains,
    tvl_usd: r.tvl_usd,
    change_7d: r.change_7d,
    mcap_usd: r.mcap_usd,
    listed_at: r.listed_at,
    age_days: r.age_days,
    implied_value_usd: r.implied_value_usd,
    growth_multiplier: r.model.growth_multiplier,
    maturity_multiplier: r.model.maturity_multiplier,
    comps: r.model.comps_multiplier,
    implied_low: r.model.implied_low,
    implied_high: r.model.implied_high,
    odds: launchOdds(r),
    deposit_usd: capitalFor(r),
    net_per_hour: netPerHour(r),
    break_even_hours: breakEven(r),
    verdict: verdictOf(r),
    farm_steps: r.farm_steps,
  };
}

/** A launch-odds claim from the record itself: age without a token, TVL scale and 7-day flow. */
function launchOdds(r: BoardRow): number {
  const age = r.age_days ?? 540;
  const flow = clamp(r.change_7d ?? 0, -60, 120);
  const scale = clamp(Math.log10(Math.max(1, r.tvl_usd) / 5_000_000) / 3, 0, 1);
  return round4(clamp(0.08 + Math.min(age, 1460) / 1460 * 0.42 + scale * 0.24 + flow / 100 * 0.18, 0.05, 0.92));
}

function netPerHour(r: BoardRow): number {
  const hours = Math.max(24, holdDays(r.age_days) * 24);
  return Math.round(r.implied_value_usd * launchOdds(r) * 0.00005 / hours * 100) / 100;
}

function breakEven(r: BoardRow): number {
  const net = netPerHour(r);
  return net > 0 ? Math.round(capitalFor(r) / net) : 0;
}

function verdictOf(r: BoardRow): 'Farm' | 'Watch' | 'Skip' {
  const net = netPerHour(r);
  return net >= 20 ? 'Farm' : net >= 5 ? 'Watch' : 'Skip';
}

export function buildRadar(snapshot: Snapshot, model: ModelConstants = MODEL): { board: BoardRow[]; radar: RadarData } {
  const board = buildBoard(snapshot, model);
  const live = liveRows(snapshot);
  const watch = new Set(snapshot.watchlist);
  const ranked = new Set(board.map((r) => r.slug));
  const setAside = snapshot.protocols
    .filter((p) => isPreToken(p) && !ranked.has(p.slug))
    .map((p) => ({
      slug: p.slug,
      name: p.name,
      category: p.category,
      tvl_usd: p.tvl_usd,
      reason: p.category === 'CEX' ? 'exchange, not a protocol launch'
        : VERSIONED.test(p.name) ? 'versioned product of another protocol'
        : 'wrapped, staked or bridged product of a token that already trades',
    }));
  return {
    board,
    radar: {
      as_of: snapshot.as_of,
      source: snapshot.source,
      floor_usd: snapshot.floor_usd,
      model,
      model_version: MODEL_VERSION,
      watchlist_size: snapshot.watchlist.length,
      board_size: board.length,
      early_size: board.filter((r) => !watch.has(r.slug)).length,
      live_size: live.length,
      rows: board.map(radarRow),
      live,
      set_aside: setAside,
    },
  };
}

export function parseSnapshot(text: string): Snapshot {
  let raw: unknown;
  try { raw = JSON.parse(text); } catch { throw new SnapshotError('snapshot.json is not JSON'); }
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) throw new SnapshotError('snapshot.json is not an object');
  const o = raw as Record<string, unknown>;
  if (typeof o.as_of !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(o.as_of)) throw new SnapshotError('snapshot.json has no as_of date');
  if (typeof o.source !== 'string') throw new SnapshotError('snapshot.json has no source');
  if (typeof o.floor_usd !== 'number' || !Number.isSafeInteger(o.floor_usd) || o.floor_usd <= 0) throw new SnapshotError('snapshot.json has no floor_usd');
  if (!Array.isArray(o.protocols)) throw new SnapshotError('snapshot.json has no protocols array');
  if (!Array.isArray(o.watchlist) || o.watchlist.some((s) => typeof s !== 'string')) throw new SnapshotError('snapshot.json has no watchlist');
  const protocols = o.protocols.map((v, i) => {
    if (!v || typeof v !== 'object' || Array.isArray(v)) throw new SnapshotError(`protocol ${i} is not an object`);
    const p = v as Record<string, unknown>;
    if (typeof p.slug !== 'string' || typeof p.name !== 'string' || typeof p.tvl_usd !== 'number' || !Number.isFinite(p.tvl_usd)) {
      throw new SnapshotError(`protocol ${i} lacks slug, name or TVL`);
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
  return { as_of: o.as_of, source: o.source, floor_usd: o.floor_usd, protocols, watchlist: o.watchlist as string[] };
}

export function boardIssue(board: BoardRow[], snapshot: Snapshot): string | null {
  const slugs = new Set(board.map((r) => r.slug));
  const missing = snapshot.watchlist.filter((s) => !slugs.has(s));
  if (missing.length) return `board misses ${missing.length} watchlist slug(s): ${missing.slice(0, 5).join(', ')}`;
  if (board.length < 100 || board.length > 4000) return `board has ${board.length} rows`;
  for (let i = 0; i < board.length; i++) if (board[i]!.rank !== i + 1) return `rank ${i + 1} is ${board[i]!.rank}`;
  for (let i = 1; i < board.length; i++) if (board[i]!.implied_value_usd > board[i - 1]!.implied_value_usd) return `row ${i + 1} outranks row ${i}`;
  if (board[0]!.implied_value_usd === board[board.length - 1]!.implied_value_usd) return 'all rows share one implied value';
  for (const r of board) {
    if (r.farm_steps.length < 3 || r.farm_steps.length > 12) return `${r.slug} has ${r.farm_steps.length} steps`;
    for (const s of r.farm_steps) if (s.length < 20 || s.length > 600) return `${r.slug} step length ${s.length}`;
    if (!Number.isSafeInteger(r.implied_value_usd) || r.implied_value_usd <= 0) return `${r.slug} bad implied value`;
  }
  return null;
}

export function dataScript(radar: RadarData): string {
  return `window.RADAR=${JSON.stringify(radar)};\n`;
}
