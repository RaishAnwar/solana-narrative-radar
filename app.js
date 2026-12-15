"use strict";
/* Solana Narrative Radar — live CoinGecko sector rotation for the Solana ecosystem.
   No fabricated data: on API failure we show an error or a labelled cached snapshot. */

const API = "https://api.coingecko.com/api/v3";
const CACHE_KEY = "snr-cache-v2";
const CACHE_TTL_MS = 5 * 60 * 1000;
/* Smart live refresh: coins/markets every 30s, the slower categories+trending
   every 120s offset by 15s so they never share a tick with markets.
   Steady state = 2 + 0.5 + 0.5 = 3 CoinGecko calls/min — the same total as
   the old all-endpoints-every-60s scheme, but the main numbers are 2x fresher
   and far from free-API rate limits (10s all-endpoints would be 18/min). */
const REFRESH = { coinsMs: 30000, slowMs: 120000, slowOffsetMs: 15000 };
/* Progressive 429 backoff: 60s, then 120s, capped there; a longer
   Retry-After from CoinGecko wins (capped at 5 min so we always retry). */
function backoffDelayMs(level, retryAfterSec) {
  const base = Math.min(120000, 60000 * Math.pow(2, Math.max(0, level - 1)));
  const ra = Number(retryAfterSec);
  return Number.isFinite(ra) && ra > 0 ? Math.min(300000, Math.max(base, ra * 1000)) : base;
}

/* Transparent, hand-curated sector map (CoinGecko coin id -> sector).
   Anything unmapped lands in "Other Solana" rather than being forced into a narrative. */
const SECTOR_MAP = {
  // DeFi: DEXes, lending, perps, aggregators, yield
  "jupiter-exchange-solana": "DeFi", "raydium": "DeFi", "kamino": "DeFi", "meteora": "DeFi",
  "orca": "DeFi", "drift-protocol": "DeFi", "jupiter-perpetuals-liquidity-provider-token": "DeFi",
  "marginfi": "DeFi", "solend": "DeFi", "lifinity": "DeFi", "saber": "DeFi", "mercurial": "DeFi",
  "pump-fun": "DeFi", "backpack": "DeFi", "debridge": "DeFi", "wormhole": "DeFi",
  // Staking / liquid staking
  "jito-governance-token": "Staking / LST", "msol": "Staking / LST", "jupiter-staked-sol": "Staking / LST",
  "jito-staked-sol": "Staking / LST", "binance-staked-sol": "Staking / LST", "drift-staked-sol": "Staking / LST",
  "phantom-staked-sol": "Staking / LST", "socean-staked-sol": "Staking / LST", "dfdv-staked-sol": "Staking / LST",
  "the-vault-staked-sol": "Staking / LST", "jpool": "Staking / LST",
  // DePIN
  "render-token": "DePIN", "grass": "DePIN", "geodnet": "DePIN", "doublezero": "DePIN",
  "helium": "DePIN", "hivemapper": "DePIN", "io-net": "DePIN", "nosana": "DePIN", "dawn-protocol": "DePIN",
  // AI
  "virtual-protocol": "AI", "ai16z": "AI", "griffain": "AI", "zerebro": "AI", "swarms": "AI",
  "arc": "AI", "goatseus-maximus": "AI", "fartcoin": "AI",
  // Memecoins
  "bonk": "Memecoins", "dogwifcoin": "Memecoins", "official-trump": "Memecoins", "spx6900": "Memecoins",
  "popcat": "Memecoins", "cat-in-a-dogs-world": "Memecoins", "book-of-meme": "Memecoins",
  "michi": "Memecoins", "ponke": "Memecoins", "useless-3": "Memecoins", "non-playable-coin": "Memecoins",
  "yzy": "Memecoins", "fight-2": "Memecoins", "seeker": "Memecoins",
  // RWA / tokenized funds (tokenized stocks are excluded entirely, see EXCLUDE_PATTERNS)
  "hashnote-usyc": "RWA", "ondo-us-dollar-yield": "RWA", "blackrock-usd-institutional-digital-liquidity-fund": "RWA",
  "superstate-short-duration-us-government-securities-fund-ustb": "RWA", "ousg": "RWA",
  "janus-henderson-anemoy-aaa-clo-fund": "RWA", "vaneck-treasury-fund": "RWA",
  "apollo-diversified-credit-securitize-fund": "RWA", "hastra-prime": "RWA", "onyc": "RWA",
  "collector-crypt": "RWA",
  // Payments
  "zebec-network": "Payments", "helio": "Payments", "sphere": "Payments",
  // Infrastructure / oracles / data
  "pyth-network": "Infrastructure", "chainlink": "Infrastructure", "soon-2": "Infrastructure",
  "zama": "Infrastructure", "switchboard": "Infrastructure", "solana-name-service": "Infrastructure",
  // Gaming / NFT / consumer
  "pudgy-penguins": "Gaming / Consumer", "star-atlas": "Gaming / Consumer", "aurory": "Gaming / Consumer",
  "stepn": "Gaming / Consumer", "genopets": "Gaming / Consumer", "chiliz": "Gaming / Consumer",
  "gala": "Gaming / Consumer", "basic-attention-token": "Gaming / Consumer",
  // Multichain majors that CoinGecko also tags solana-ecosystem (kept, but labelled by function)
  "aave": "DeFi", "ethena": "DeFi", "pancakeswap-token": "DeFi", "instadapp": "DeFi",
  "olympus": "DeFi", "swissborg": "DeFi", "world-liberty-financial": "DeFi",
  "injective-protocol": "Infrastructure", "starknet": "Infrastructure", "gatechain-token": "Infrastructure",
  "bybit-staked-sol": "Staking / LST", "aethir": "DePIN", "peaq-2": "DePIN",
  "dog-go-to-the-moon-rune": "Memecoins", "jelly-my-jelly": "Memecoins", "ozapay": "Payments"
};

/* Excluded from the universe: stablecoins, wrapped/bridged assets, tokenized stocks.
   They dominate raw category market cap and would hide the actual narrative rotation. */
const EXCLUDE_IDS = new Set([
  "tether", "usd-coin", "usds", "ethena-usde", "global-dollar", "paypal-usd", "usd1-wlfi",
  "open-usd", "usdgo", "sofiusd", "euro-coin", "usdtb", "agora-dollar", "allunity-chf",
  "apyusd", "frax-usd", "usd-infra", "cash-4", "apxusd", "susdai", "syrupusdc", "usx",
  "wrapped-bitcoin", "coinbase-wrapped-btc", "gate-wrapped-btc", "solv-btc", "ignition-fbtc",
  "tbtc", "lombard-staked-btc", "universal-btc", "wrapped-solana", "pax-gold", "tether-gold-tokens",
  "matrixdock-gold", "societe-generale-forge-eurcv", "ethena-staked-usde", "wrappedm-by-m0",
  "hastra-wrapped-ylds", "wrapped-savings-rusd", "re-protocol-reusd", "omnibridge-bridged-zcash-solana"
]);
const EXCLUDE_PATTERNS = [/xstock/, /tokenized-stock/, /tokenized-etf/, /-usd.*stable/, /stable.*-usd/];

const GLOBAL_SECTORS = [
  { label: "DePIN", categoryId: "depin", sector: "DePIN" },
  { label: "AI", categoryId: "artificial-intelligence", sector: "AI" },
  { label: "RWA", categoryId: "real-world-assets-rwa", sector: "RWA" },
  { label: "Memecoins", categoryId: "meme-token", sector: "Memecoins" },
  { label: "Payments", categoryId: "payment-solutions", sector: "Payments" },
  { label: "DeFi", categoryId: "decentralized-finance-defi", sector: "DeFi" }
];

const SECTOR_COLORS = {
  "SOL (benchmark)": "#e8ecf6", "DeFi": "#9945ff", "Staking / LST": "#5b8cff",
  "DePIN": "#14f195", "AI": "#ff5ca8", "Memecoins": "#ffb020", "RWA": "#2dd4ff",
  "Payments": "#7CFC9A", "Infrastructure": "#b18cff", "Gaming / Consumer": "#ff7a59",
  "Other Solana": "#8a94ad"
};
const colorOf = (name) => SECTOR_COLORS[name] || "#8a94ad";
const num = (v) => (typeof v === "number" && Number.isFinite(v) ? v : null);
const sym = (c) => String(c?.symbol || "?").toUpperCase();
const coinName = (c) => String(c?.name || c?.id || "Unknown");

function isExcluded(coin) {
  return !!coin && (EXCLUDE_IDS.has(coin.id) || EXCLUDE_PATTERNS.some((re) => re.test(String(coin.id || ""))));
}
function sectorOf(coin) {
  if (!coin) return "Other Solana";
  if (coin.id === "solana") return "SOL (benchmark)";
  return SECTOR_MAP[coin.id] || "Other Solana";
}
function weightedChange(coins, field) {
  let n = 0, d = 0;
  for (const c of Array.isArray(coins) ? coins : []) {
    const v = num(c[field]), m = num(c.market_cap);
    if (v !== null && m > 0) { n += v * m; d += m; }
  }
  return d ? n / d : null;
}
/* Market-cap-weighted 7d index (start = 100) from member sparklines. */
function sectorSpark(coins) {
  const series = coins
    .map((c) => ({ m: num(c.market_cap) || 0, p: c.sparkline_in_7d?.price }))
    .filter((s) => s.m > 0 && Array.isArray(s.p) && s.p.length >= 100 && num(s.p[0]) > 0);
  if (!series.length) return null;
  const len = Math.min(...series.map((s) => s.p.length));
  const out = [];
  for (let i = 0; i < len; i++) {
    let v = 0, w = 0;
    for (const s of series) {
      const p = num(s.p[s.p.length - len + i]);
      const base = num(s.p[s.p.length - len]);
      if (p !== null && base > 0) { v += (p / base) * s.m; w += s.m; }
    }
    out.push(w ? (v / w) * 100 : null);
  }
  return out.every((v) => v === null) ? null : out;
}
function analyse(coins) {
  const list = Array.isArray(coins) ? coins : [];
  const universe = list.filter((c) => c && !isExcluded(c) && num(c.market_cap) > 0);
  const total = universe.reduce((s, c) => s + c.market_cap, 0);
  const bySector = new Map();
  for (const c of universe) {
    const s = sectorOf(c);
    if (!bySector.has(s)) bySector.set(s, []);
    bySector.get(s).push(c);
  }
  const universeW24 = weightedChange(universe, "price_change_percentage_24h_in_currency");
  const sectors = [...bySector.entries()].map(([name, members]) => {
    const sorted = [...members].sort((a, b) => b.market_cap - a.market_cap);
    const mcap = sorted.reduce((s, c) => s + c.market_cap, 0);
    const w24 = weightedChange(sorted, "price_change_percentage_24h_in_currency");
    const w7 = weightedChange(sorted, "price_change_percentage_7d_in_currency");
    const withChange = sorted.filter((c) => num(c.price_change_percentage_24h_in_currency) !== null);
    const green = withChange.filter((c) => c.price_change_percentage_24h_in_currency > 0).length;
    const volume = sorted.reduce((s, c) => s + (num(c.total_volume) || 0), 0);
    const share = total ? (mcap / total) * 100 : 0;
    /* Approximate share 24h ago from weighted moves: share_now = share_then x
       (1+sector)/(1+universe). Labelled approximate wherever shown. */
    const shareDelta = w24 !== null && universeW24 !== null && (1 + w24 / 100) > 0
      ? share - share * (1 + universeW24 / 100) / (1 + w24 / 100) : null;
    /* Driver = coin contributing most (pp) to the sector's weighted 24h move. */
    let driver = null;
    for (const c of sorted) {
      const ch = num(c.price_change_percentage_24h_in_currency);
      if (ch === null || !mcap) continue;
      const contribution = (c.market_cap / mcap) * ch;
      if (!driver || Math.abs(contribution) > Math.abs(driver.contribution))
        driver = { coin: c, contribution, change: ch };
    }
    return {
      name, coins: sorted, mcap, volume, share, shareDelta, driver,
      w24, w7,
      score: w24 === null && w7 === null ? null : (w24 ?? 0) + 0.35 * (w7 ?? 0),
      breadth: withChange.length ? (green / withChange.length) * 100 : null,
      heat: mcap ? (100 * volume) / mcap : null,
      spark: sectorSpark(sorted)
    };
  }).sort((a, b) => (b.score ?? -Infinity) - (a.score ?? -Infinity));
  const sol = universe.find((c) => c.id === "solana") || null;
  const movers = universe.filter((c) => c.id !== "solana" && c.market_cap >= 5e6 &&
    num(c.price_change_percentage_24h_in_currency) !== null);
  const byChange = [...movers].sort((a, b) =>
    b.price_change_percentage_24h_in_currency - a.price_change_percentage_24h_in_currency);
  const gainers = byChange.filter((c) => c.price_change_percentage_24h_in_currency > 0).slice(0, 8);
  const losers = byChange.filter((c) => c.price_change_percentage_24h_in_currency < 0).slice(-8).reverse();
  const withChange = universe.filter((c) => num(c.price_change_percentage_24h_in_currency) !== null);
  const greenAll = withChange.filter((c) => c.price_change_percentage_24h_in_currency > 0).length;
  return {
    universe, total, sectors, sol, gainers, losers,
    breadth: withChange.length ? (greenAll / withChange.length) * 100 : null,
    breadthCount: [greenAll, withChange.length],
    volume: universe.reduce((s, c) => s + (num(c.total_volume) || 0), 0),
    universeW24,
    excludedCount: list.filter((c) => c && isExcluded(c)).length,
    droppedCount: list.length - universe.length - list.filter((c) => c && isExcluded(c)).length
  };
}
function buildNote(a, when) {
  const ranked = a.sectors.filter((s) => s.name !== "SOL (benchmark)" && s.score !== null);
  const top = ranked[0], bottom = ranked[ranked.length - 1];
  const g = a.gainers[0], l = a.losers[0];
  const lines = [
    `Solana Narrative Radar — ${when}`,
    `SOL is ${fmtPct(a.sol?.price_change_percentage_24h_in_currency)} in 24h (${fmtPct(a.sol?.price_change_percentage_7d_in_currency)} in 7d) at ${fmtPrice(a.sol?.current_price)}. The tracked Solana universe (ex-stablecoins/wrapped) sits at ${fmtUsd(a.total)} market cap with ${a.breadth === null ? "—" : a.breadth.toFixed(0) + "%"} of coins green today.`,
    top ? `Rotation leader: ${top.name} — ${top.share.toFixed(1)}% of Solana share, ${fmtPct(top.w24)} weighted 24h, ${fmtPct(top.w7)} weighted 7d, ${top.breadth === null ? "—" : top.breadth.toFixed(0) + "%"} breadth. Largest names: ${top.coins.slice(0, 3).map(sym).join(", ")}.` : "",
    bottom && bottom !== top ? `Lagging: ${bottom.name} — ${fmtPct(bottom.w24)} weighted 24h despite holding ${bottom.share.toFixed(1)}% share.` : "",
    g && l ? `Biggest mover up: ${coinName(g)} (${sym(g)}) ${fmtPct(g.price_change_percentage_24h_in_currency)}. Biggest down: ${coinName(l)} (${sym(l)}) ${fmtPct(l.price_change_percentage_24h_in_currency)}.` : "",
    `Data: CoinGecko solana-ecosystem category, stablecoins/wrapped/tokenized stocks excluded. Not financial advice.`
  ];
  return lines.filter(Boolean).join("\n\n");
}
/* Narrative Shift insight cards: plain-English, computed only from the same
   live numbers shown on the page. No prediction, no invented figures. */
function buildInsights(a, categories) {
  const ranked = a.sectors.filter((s) => s.name !== "SOL (benchmark)" && s.name !== "Other Solana" && s.score !== null);
  if (!ranked.length) return [];
  const top = ranked[0], bottom = ranked[ranked.length - 1];
  const insights = [];
  const strength = Math.abs(top.score) >= 3 ? "Strong" : Math.abs(top.score) >= 1.5 ? "Moderate" : "Weak";
  const breadthWord = top.breadth === null ? "breadth unknown"
    : top.breadth >= 60 ? `broad — ${top.breadth.toFixed(0)}% of its coins are green`
    : top.breadth <= 40 ? `narrow — only ${top.breadth.toFixed(0)}% of its coins are green, so a few names carry it`
    : `mixed — ${top.breadth.toFixed(0)}% of its coins are green`;
  const driverText = top.driver
    ? ` Biggest driver: ${coinName(top.driver.coin)} (${sym(top.driver.coin)}), ${fmtPct(top.driver.change)} in 24h, contributing ${top.driver.contribution >= 0 ? "+" : ""}${top.driver.contribution.toFixed(2)}pp of the sector move.`
    : "";
  insights.push({
    tag: `${strength} rotation signal`,
    sector: top.name,
    title: `${top.name} is leading Solana rotation`,
    text: `Rotation score ${fmtScore(top.score)} (${fmtPct(top.w24)} weighted 24h, ${fmtPct(top.w7)} weighted 7d) on ${top.share.toFixed(1)}% of Solana share. The move is ${breadthWord}.${driverText}`
  });
  const byShare = ranked.filter((s) => s.shareDelta !== null)
    .sort((x, y) => y.shareDelta - x.shareDelta);
  if (byShare.length >= 2) {
    const gainer = byShare[0], loser = byShare[byShare.length - 1];
    insights.push({
      tag: "Share shift · approx. 24h",
      sector: gainer.name,
      title: `${gainer.name} is gaining share, ${loser.name} is losing it`,
      text: `${gainer.name} share is up about ${Math.abs(gainer.shareDelta).toFixed(2)}pp in 24h (now ${gainer.share.toFixed(1)}%); ${loser.name} is down about ${Math.abs(loser.shareDelta).toFixed(2)}pp (now ${loser.share.toFixed(1)}%). Share change is approximated from market-cap-weighted 24h moves versus the whole tracked universe (${fmtPct(a.universeW24)}).`
    });
  }
  if (a.breadth !== null) {
    const regime = a.breadth >= 60 ? "risk-on breadth" : a.breadth <= 40 ? "risk-off breadth" : "split breadth";
    insights.push({
      tag: "Market regime",
      sector: null,
      title: `${a.breadth.toFixed(0)}% of Solana coins are green — ${regime}`,
      text: `${a.breadthCount[0]} of ${a.breadthCount[1]} tracked coins with 24h data are up, while SOL is ${fmtPct(a.sol?.price_change_percentage_24h_in_currency)} and the universe is ${fmtPct(a.universeW24)} market-cap-weighted. ${bottom && bottom !== top ? `Weakest narrative: ${bottom.name} (${fmtScore(bottom.score)}, ${fmtPct(bottom.w24)} weighted 24h).` : ""}`
    });
  }
  const catById = new Map((Array.isArray(categories) ? categories : []).map((c) => [c.id, c]));
  const sectorByName = new Map(a.sectors.map((s) => [s.name, s]));
  const gaps = GLOBAL_SECTORS.map(({ label, categoryId, sector }) => {
    const gw = num(catById.get(categoryId)?.market_cap_change_24h);
    const sw = sectorByName.get(sector)?.w24 ?? null;
    if (gw === null || sw === null || Math.abs(gw) > 25) return null; // distorted global figure, skip
    return { label, sector, gw, sw, gap: sw - gw };
  }).filter(Boolean).sort((x, y) => y.gap - x.gap);
  if (gaps.length) {
    const lead = gaps[0], lag = gaps[gaps.length - 1];
    insights.push({
      tag: "Solana vs global",
      sector: lead.sector,
      title: lead.gap >= 0 ? `Solana ${lead.label} is beating its global sector` : `Solana sectors are lagging globally`,
      text: `Biggest lead: Solana ${lead.label} ${fmtPct(lead.sw)} vs global ${lead.label} ${fmtPct(lead.gw)} (gap ${fmtPct(lead.gap)}). ${lag !== lead ? `Biggest lag: Solana ${lag.label} ${fmtPct(lag.sw)} vs global ${fmtPct(lag.gw)} (gap ${fmtPct(lag.gap)}). ` : ""}A positive gap means Solana-specific strength, not just global sector beta.`
    });
  }
  return insights.map((i) => ({ ...i, copy: `${i.title}. ${i.text} — Solana Narrative Radar (live CoinGecko data, ex-stablecoins/wrapped). Not financial advice.` }));
}
const fmtUsd = (v) => {
  v = num(v); if (v === null) return "—";
  const a = Math.abs(v), sign = v < 0 ? "-" : "";
  return a >= 1e12 ? `${sign}$${(a / 1e12).toFixed(2)}T`
    : a >= 1e9 ? `${sign}$${(a / 1e9).toFixed(2)}B`
    : a >= 1e6 ? `${sign}$${(a / 1e6).toFixed(1)}M`
    : a >= 1e3 ? `${sign}$${(a / 1e3).toFixed(1)}K`
    : `${sign}$${a.toLocaleString("en-US", { maximumFractionDigits: 2 })}`;
};
const fmtPrice = (v) => {
  v = num(v); if (v === null) return "—";
  if (v >= 1000) return "$" + v.toLocaleString("en-US", { maximumFractionDigits: 0 });
  if (v >= 1) return "$" + v.toFixed(2);
  if (v >= 0.01) return "$" + v.toFixed(4);
  if (v > 0) return "$" + v.toPrecision(3);
  return "$0";
};
const fmtPct = (v) => { v = num(v); return v === null ? "—" : (v >= 0 ? "+" : "") + v.toFixed(2) + "%"; };
const fmtScore = (v) => { v = num(v); return v === null ? "—" : (v >= 0 ? "+" : "") + v.toFixed(2); };
const cls = (v) => { v = num(v); return v === null ? "flat" : v > 0 ? "pos" : v < 0 ? "neg" : "flat"; };
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (m) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[m]));


/* ---- Onchain Pulse: trending Solana DEX pools (GeckoTerminal) ----
   GeckoTerminal is CoinGecko's onchain product; its public API is keyless.
   This block is fully isolated: any failure hides the section and can
   never affect the CoinGecko dashboard above/below it. */
const PULSE_URL = "https://api.geckoterminal.com/api/v2/networks/solana/trending_pools";
const PULSE_MS = 120000;
const DEX_LABELS = { pumpswap: "PumpSwap", raydium: "Raydium", "raydium-clmm": "Raydium CLMM",
  meteora: "Meteora", "meteora-dlmm": "Meteora DLMM", "meteora-damm-v2": "Meteora DAMM v2", orca: "Orca", "orca-whirlpools": "Orca",
  lifinity: "Lifinity", phoenix: "Phoenix", openbook: "OpenBook", fluxbeam: "FluxBeam" };
const dexLabel = (id) => {
  const s = String(id || "").trim().toLowerCase();
  if (!s) return "DEX";
  return DEX_LABELS[s] || s.split(/[-_]/).map((w) => w ? w[0].toUpperCase() + w.slice(1) : w).join(" ");
};
const strNum = (v) => { const n = typeof v === "string" ? Number(v) : v; return num(n); };
function fmtAge(createdAt, nowMs) {
  const t = Date.parse(createdAt);
  if (!Number.isFinite(t)) return "—";
  const mins = Math.max(0, Math.floor(((nowMs ?? Date.now()) - t) / 60000));
  if (mins < 60) return mins + "m old";
  const hrs = Math.floor(mins / 60);
  if (hrs < 48) return hrs + "h old";
  const days = Math.floor(hrs / 24);
  return days < 365 ? days + "d old" : (days / 365).toFixed(1) + "y old";
}
/* Normalise a GeckoTerminal trending_pools payload into display rows.
   Malformed entries are dropped, never repaired with invented numbers. */
function parsePools(json, limit = 8) {
  const rows = Array.isArray(json?.data) ? json.data : [];
  const pools = [];
  for (const row of rows) {
    const a = row?.attributes;
    if (!a || typeof a.name !== "string" || !a.name.trim()) continue;
    const tx = a.transactions?.h24 || {};
    pools.push({
      name: a.name.trim(),
      dex: dexLabel(row?.relationships?.dex?.data?.id),
      liquidity: strNum(a.reserve_in_usd),
      volume24h: strNum(a.volume_usd?.h24),
      buys24h: num(tx.buys), sells24h: num(tx.sells),
      change24h: strNum(a.price_change_percentage?.h24),
      createdAt: typeof a.pool_created_at === "string" ? a.pool_created_at : null
    });
    if (pools.length >= limit) break;
  }
  return pools;
}
/* One plain-English read from the pool data itself (descriptive only). */
function poolTakeaway(pools, nowMs) {
  const list = Array.isArray(pools) ? pools : [];
  if (!list.length) return "";
  const buys = list.reduce((s, p) => s + (num(p.buys24h) || 0), 0);
  const sells = list.reduce((s, p) => s + (num(p.sells24h) || 0), 0);
  const total = buys + sells;
  const hot = [...list].filter((p) => num(p.volume24h) !== null)
    .sort((x, y) => y.volume24h - x.volume24h)[0];
  const fresh = list.filter((p) => {
    const t = Date.parse(p.createdAt);
    return Number.isFinite(t) && ((nowMs ?? Date.now()) - t) < 7 * 86400000;
  }).length;
  const parts = [];
  if (total > 0) {
    const buyShare = Math.round((100 * buys) / total);
    const pressure = buyShare >= 55 ? "Buyers are pressing"
      : buyShare <= 45 ? "Sellers are pressing" : "Buy and sell pressure is balanced";
    parts.push(`${pressure}: ${buyShare}% of the ${total.toLocaleString("en-US")} trades in Solana's top trending pools over 24h are buys (${buys.toLocaleString("en-US")} buys vs ${sells.toLocaleString("en-US")} sells).`);
  }
  if (hot) parts.push(`Deepest activity: ${hot.name} on ${hot.dex} (${fmtUsd(hot.volume24h)} traded in 24h).`);
  if (fresh) parts.push(`${fresh} of these ${list.length} pools ${fresh === 1 ? "is" : "are"} under a week old — fresh launches are where the action is, and where the risk is.`);
  return parts.join(" ");
}

/* Inline SVG sparkline from a numeric series (nulls skipped). */
function sparkSvg(series, color, w = 120, h = 34) {
  if (!Array.isArray(series)) return "";
  const pts = series.map((v, i) => [i, num(v)]).filter(([, v]) => v !== null);
  if (pts.length < 2) return "";
  const vals = pts.map(([, v]) => v);
  const min = Math.min(...vals), max = Math.max(...vals), range = max - min || 1;
  const step = Math.max(1, Math.floor(pts.length / 60));
  const sampled = pts.filter((_, i) => i % step === 0 || i === pts.length - 1);
  const coords = sampled.map(([i, v]) =>
    `${((i / (series.length - 1)) * w).toFixed(1)},${(h - 3 - ((v - min) / range) * (h - 6)).toFixed(1)}`).join(" ");
  const last = sampled[sampled.length - 1];
  const lx = ((last[0] / (series.length - 1)) * w).toFixed(1);
  const ly = (h - 3 - ((last[1] - min) / range) * (h - 6)).toFixed(1);
  return `<svg class="spark" viewBox="0 0 ${w} ${h}" width="${w}" height="${h}" role="img" aria-label="7 day trend">` +
    `<polyline points="${coords}" fill="none" stroke="${color}" stroke-width="2" stroke-linejoin="round" stroke-linecap="round"/>` +
    `<circle cx="${lx}" cy="${ly}" r="2.6" fill="${color}"/></svg>`;
}
function breadthGauge(pct) {
  if (pct === null) return "";
  const angle = Math.PI * (1 - Math.min(100, Math.max(0, pct)) / 100);
  const x = 60 + 48 * Math.cos(angle), y = 58 - 48 * Math.sin(angle);
  const large = pct > 50 ? 1 : 0;
  const color = pct >= 55 ? "var(--green)" : pct <= 45 ? "var(--red)" : "var(--amber)";
  return `<svg class="gauge" viewBox="0 0 120 66" role="img" aria-label="Breadth ${pct.toFixed(0)} percent of coins green">` +
    `<path d="M12 58 A48 48 0 0 1 108 58" fill="none" stroke="#232c47" stroke-width="10" stroke-linecap="round"/>` +
    `<path d="M12 58 A48 48 0 ${large} 1 ${x.toFixed(1)} ${y.toFixed(1)}" fill="none" stroke="${color}" stroke-width="10" stroke-linecap="round"/>` +
    `<text x="60" y="52" text-anchor="middle" class="gauge-num">${pct.toFixed(0)}%</text></svg>`;
}
function scatterSvg(sectors) {
  const pts = sectors.filter((s) => s.score !== null && s.share > 0);
  if (pts.length < 2) return `<p class="note">Not enough sector data to plot.</p>`;
  const W = 860, H = 380, pad = { l: 56, r: 24, t: 26, b: 44 };
  const maxShare = Math.max(...pts.map((s) => s.share));
  const scores = pts.map((s) => s.score);
  let yMin = Math.min(0, ...scores), yMax = Math.max(0, ...scores);
  const yPad = Math.max(0.6, (yMax - yMin) * 0.18); yMin -= yPad; yMax += yPad;
  const x = (share) => pad.l + (Math.sqrt(share / maxShare)) * (W - pad.l - pad.r);
  const y = (score) => pad.t + (1 - (score - yMin) / (yMax - yMin)) * (H - pad.t - pad.b);
  const maxMcap = Math.max(...pts.map((s) => s.mcap));
  const r = (m) => 7 + 20 * Math.sqrt(m / maxMcap);
  const grid = [0.25, 0.5, 0.75, 1].map((f) => {
    const share = maxShare * f * f, gx = x(share);
    return `<line x1="${gx}" y1="${pad.t}" x2="${gx}" y2="${H - pad.b}" class="grid-line"/>` +
      `<text x="${gx}" y="${H - pad.b + 18}" text-anchor="middle" class="axis">${share.toFixed(share < 1 ? 2 : 0)}%</text>`;
  }).join("");
  const placedLabels = [];
  const bubbles = pts.map((s) => {
    const cx = x(s.share), cy = y(s.score), rad = r(s.mcap), c = colorOf(s.name);
    let labelY = cy - rad - 6 < pad.t ? cy + rad + 16 : cy - rad - 6;
    // Keep labels inside the chart: anchor inward near either edge (SOL sits far right).
    const half = s.name.length * 3.6;
    let labelX = cx, anchor = "middle";
    if (cx + half > W - 4) { labelX = W - 4; anchor = "end"; }
    else if (cx - half < pad.l - 8) { labelX = pad.l - 8; anchor = "start"; }
    // Nudge a label down when it would sit on an earlier one (e.g. Payments/Gaming).
    const box = () => ({ x1: anchor === "end" ? labelX - half * 2 : anchor === "start" ? labelX : labelX - half,
      x2: anchor === "end" ? labelX : anchor === "start" ? labelX + half * 2 : labelX + half, y: labelY });
    for (let i = 0; i < 4; i++) {
      const b = box();
      if (!placedLabels.some((p) => Math.abs(p.y - b.y) < 13 && b.x1 < p.x2 && p.x1 < b.x2)) break;
      labelY += 14;
    }
    placedLabels.push(box());
    return `<g class="bubble"><title>${esc(s.name)} — ${s.share.toFixed(1)}% share, rotation ${fmtScore(s.score)}, ${fmtUsd(s.mcap)}</title>` +
      `<circle cx="${cx.toFixed(1)}" cy="${cy.toFixed(1)}" r="${rad.toFixed(1)}" fill="${c}" fill-opacity="0.28" stroke="${c}" stroke-width="1.6"/>` +
      `<text x="${labelX.toFixed(1)}" y="${labelY.toFixed(1)}" text-anchor="${anchor}" class="bubble-label">${esc(s.name)}</text></g>`;
  }).join("");
  return `<svg class="scatter" viewBox="0 0 ${W} ${H}" role="img" aria-label="Sector share versus rotation score bubble chart">` +
    grid +
    `<line x1="${pad.l}" y1="${y(0)}" x2="${W - pad.r}" y2="${y(0)}" class="zero-line"/>` +
    `<text x="${pad.l - 8}" y="${y(0) + 4}" text-anchor="end" class="axis">0</text>` +
    `<text x="${pad.l - 8}" y="${y(yMax - yPad) + 4}" text-anchor="end" class="axis">${fmtScore(yMax - yPad)}</text>` +
    `<text x="${pad.l - 8}" y="${y(yMin + yPad) + 4}" text-anchor="end" class="axis">${fmtScore(yMin + yPad)}</text>` +
    `<text x="${(W + pad.l) / 2}" y="${H - 4}" text-anchor="middle" class="axis">Share of Solana market cap (sqrt scale) →</text>` +
    `<text x="14" y="${H / 2}" text-anchor="middle" transform="rotate(-90 14 ${H / 2})" class="axis">Rotation score →</text>` +
    bubbles + `</svg>`;
}

async function cgFetch(path, apiKey) {
  const headers = apiKey ? { "x-cg-demo-api-key": apiKey } : {};
  let res;
  const ctrl = typeof AbortController !== "undefined" ? new AbortController() : null;
  const timer = ctrl ? setTimeout(() => ctrl.abort(), 15000) : null;
  try { res = await fetch(API + path, { headers, signal: ctrl?.signal }); }
  catch (e) {
    if (e?.name === "AbortError") throw new Error("CoinGecko took too long to respond (15s timeout). Retry in a moment.");
    throw new Error("Network error reaching CoinGecko. Check your connection and retry.");
  } finally { if (timer) clearTimeout(timer); }
  if (res.status === 429) {
    const retryAfter = Number(res.headers?.get?.("Retry-After"));
    const wait = Number.isFinite(retryAfter) && retryAfter > 0 ? ` Retry after about ${Math.ceil(retryAfter)}s.` : "";
    const err = new Error(`CoinGecko rate limit hit (HTTP 429). Add a free demo API key above, or wait a minute and retry.${wait}`);
    err.status = 429;
    if (Number.isFinite(retryAfter) && retryAfter > 0) err.retryAfter = retryAfter;
    throw err;
  }
  if (res.status === 401 || res.status === 403) {
    const err = new Error(`CoinGecko rejected the request (HTTP ${res.status}) — the demo API key may be invalid. Clear it or paste a valid free key.`);
    err.status = res.status;
    throw err;
  }
  if (!res.ok) {
    const err = new Error(`CoinGecko API error HTTP ${res.status}. Retry in a moment.`);
    err.status = res.status;
    throw err;
  }
  try { return await res.json(); }
  catch (_) { throw new Error("CoinGecko returned an unreadable response. Retry in a moment."); }
}

const ENDPOINTS = {
  coins: "/coins/markets?vs_currency=usd&category=solana-ecosystem&order=market_cap_desc&per_page=250&page=1&price_change_percentage=24h,7d&sparkline=true",
  categories: "/coins/categories",
  trending: "/search/trending"
};
/* Fetch only the parts that are due (coins and/or slow=categories+trending)
   and merge into prevData. A failed part keeps its previous values with an
   honest stale warning — the page never blanks or invents numbers on a
   refresh failure. Throws only when there is no usable coins data at all. */
async function fetchParts(apiKey, parts, prevData) {
  const keys = [];
  if (parts.coins) keys.push("coins");
  if (parts.slow) keys.push("categories", "trending");
  const settled = await Promise.allSettled(keys.map((k) => cgFetch(ENDPOINTS[k], apiKey)));
  const now = Date.now();
  const data = {
    coins: prevData?.coins, categories: prevData?.categories || [],
    trending: prevData?.trending, warnings: [],
    fetchedAt: prevData?.fetchedAt || now, slowAt: prevData?.slowAt || null,
    coinsOk: false, slowOk: false, rateLimited: false, retryAfter: null, staleCoins: false
  };
  const noteErr = (err) => {
    if (err?.status === 429) {
      data.rateLimited = true;
      if (err.retryAfter) data.retryAfter = Math.max(data.retryAfter || 0, err.retryAfter);
    }
  };
  settled.forEach((result, i) => {
    const key = keys[i];
    if (result.status === "fulfilled") {
      if (key === "coins") {
        if (Array.isArray(result.value) && result.value.length) {
          data.coins = result.value; data.fetchedAt = now; data.coinsOk = true;
        } else data.warnings.push("Coin refresh returned an unexpected shape — showing previous data.");
      } else if (key === "categories") {
        if (Array.isArray(result.value)) { data.categories = result.value; data.slowOk = true; }
        else data.warnings.push("Global sector comparison unavailable: unexpected response shape.");
      } else {
        if (Array.isArray(result.value?.coins)) { data.trending = result.value; data.slowOk = true; }
        else { if (!prevData?.trending) data.trending = undefined; data.warnings.push("Trending unavailable: unexpected response shape."); }
      }
    } else {
      noteErr(result.reason);
      if (key === "coins") {
        data.coinsError = result.reason;
        if (Array.isArray(prevData?.coins) && prevData.coins.length) {
          data.staleCoins = true;
          data.warnings.push(`Live coin refresh failed (${result.reason.message}) Showing last good data from ${new Date(data.fetchedAt).toLocaleTimeString()}.`);
        }
      } else {
        const label = key === "categories" ? "Global sector comparison" : "Trending";
        const kept = key === "categories" ? prevData?.categories?.length : prevData?.trending;
        data.warnings.push(kept
          ? `${label} refresh failed — showing previous values.`
          : `${label} unavailable: ${result.reason.message}`);
      }
    }
  });
  if (!parts.coins && prevData?.staleCoins) {
    data.staleCoins = true;
    data.warnings.unshift(...(prevData.warnings || []).filter((w) => w.includes("last good data")));
  }
  if (parts.slow && data.slowOk) data.slowAt = now;
  if (!Array.isArray(data.coins) || !data.coins.length)
    throw data.coinsError || new Error("CoinGecko returned no Solana market data. Retry in a moment.");
  try {
    const { coinsError, coinsOk, slowOk, rateLimited, retryAfter, staleCoins, ...cacheable } = data;
    localStorage.setItem(CACHE_KEY, JSON.stringify({ at: data.fetchedAt, data: cacheable }));
  } catch (_) {}
  return data;
}
async function loadData(apiKey, force) {
  if (!force) {
    try {
      const cached = JSON.parse(localStorage.getItem(CACHE_KEY) || "null");
      if (cached?.data?.coins && Date.now() - cached.at < CACHE_TTL_MS)
        return { ...cached.data, cachedAt: cached.at, warnings: cached.data.warnings || [] };
    } catch (_) { /* cache is best-effort */ }
  }
  return fetchParts(apiKey, { coins: true, slow: true }, readCache());
}
function readCache() {
  try {
    const cached = JSON.parse(localStorage.getItem(CACHE_KEY) || "null");
    if (cached?.data?.coins) return { ...cached.data, cachedAt: cached.at, warnings: cached.data.warnings || [] };
  } catch (_) {}
  return null;
}
const ageText = (at) => {
  const mins = Math.max(0, Math.round((Date.now() - at) / 60000));
  return mins < 1 ? "under a minute ago" : mins === 1 ? "1 minute ago" : mins < 60 ? `${mins} minutes ago`
    : `${Math.floor(mins / 60)}h ${mins % 60}m ago`;
};

let prevMetrics = null;
let prevInsightTexts = [];
function render(data) {
  const a = analyse(data.coins);
  const when = new Date(data.fetchedAt || Date.now()).toLocaleString();
  const status = document.getElementById("status");
  status.textContent = data.cachedAt
    ? `Cached snapshot from ${new Date(data.cachedAt).toLocaleTimeString()} (${ageText(data.cachedAt)}) · ${a.universe.length} Solana coins tracked · refresh for live`
    : `Live data · updated ${when} · ${a.universe.length} Solana coins tracked`;
  document.getElementById("error").classList.add("hidden");
  const partial = document.getElementById("partial");
  const warnings = [...(data.warnings || [])];
  if (data.cachedAt && Date.now() - data.cachedAt > 30 * 60 * 1000)
    warnings.push(`This snapshot is ${ageText(data.cachedAt)} — numbers may have moved. Refresh for live data.`);
  if (warnings.length) {
    partial.classList.remove("hidden");
    partial.innerHTML = `<strong>Partial data:</strong> ${warnings.map(esc).join(" ")} ${data.cachedAt ? "Figures below are from the cached snapshot labelled above." : "Everything else on this page is live/computed as labelled."}`;
  } else partial.classList.add("hidden");

  const ranked = a.sectors.filter((s) => s.name !== "SOL (benchmark)" && s.score !== null);
  const top = ranked[0], bottom = ranked[ranked.length - 1];
  document.getElementById("verdict").innerHTML = top
    ? `<span class="verdict-label">Right now</span> <strong style="color:${colorOf(top.name)}">${esc(top.name)}</strong> is leading Solana rotation (${fmtScore(top.score)}, ${fmtPct(top.w24)} weighted 24h, ${top.breadth === null ? "—" : top.breadth.toFixed(0) + "%"} breadth)${bottom && bottom !== top ? ` while <strong style="color:${colorOf(bottom.name)}">${esc(bottom.name)}</strong> lags (${fmtScore(bottom.score)})` : ""}. SOL itself: <span class="${cls(a.sol?.price_change_percentage_24h_in_currency)}">${fmtPct(a.sol?.price_change_percentage_24h_in_currency)}</span> today.`
    : "Sector data unavailable in this snapshot.";

  const solSpark = a.sol?.sparkline_in_7d?.price;
  /* Live flash: highlight KPI cards whose headline number just changed. */
  const metrics = {
    sol: num(a.sol?.current_price), total: a.total,
    breadth: a.breadth === null ? null : Math.round(a.breadth), volume: a.volume
  };
  const flashCls = (key) => {
    if (!prevMetrics || metrics[key] === null || prevMetrics[key] === null) return "";
    if (metrics[key] === prevMetrics[key]) return "";
    return metrics[key] > prevMetrics[key] ? " flash-up" : " flash-down";
  };
  document.getElementById("kpis").innerHTML = `
    <div class="kpi card${flashCls("sol")}"><div class="label">SOL price</div>
      <div class="kpi-row"><div><div class="value">${fmtPrice(a.sol?.current_price)}</div>
      <div class="delta"><span class="${cls(a.sol?.price_change_percentage_24h_in_currency)}">${fmtPct(a.sol?.price_change_percentage_24h_in_currency)} 24h</span> · <span class="${cls(a.sol?.price_change_percentage_7d_in_currency)}">${fmtPct(a.sol?.price_change_percentage_7d_in_currency)} 7d</span></div></div>
      ${sparkSvg(solSpark, cls(a.sol?.price_change_percentage_7d_in_currency) === "neg" ? "#ff6b7a" : "#14f195", 110, 40)}</div></div>
    <div class="kpi card${flashCls("total")}"><div class="label">Solana universe mcap</div><div class="value">${fmtUsd(a.total)}</div>
      <div class="delta muted">${a.universe.length} coins · ${a.excludedCount} stables/wrapped excluded${a.droppedCount ? ` · ${a.droppedCount} without market cap dropped` : ""}</div></div>
    <div class="kpi card${flashCls("breadth")} gauge-card"><div class="label">Breadth — coins green 24h</div>
      ${breadthGauge(a.breadth)}
      <div class="delta muted">${a.breadthCount[0]} of ${a.breadthCount[1]} coins with 24h data up today (${a.universe.length} tracked)</div></div>
    <div class="kpi card${flashCls("volume")}"><div class="label">24h volume</div><div class="value">${fmtUsd(a.volume)}</div>
      <div class="delta muted">vol/mcap heat ${a.total ? (100 * a.volume / a.total).toFixed(1) + "%" : "—"} across universe</div></div>`;

  const insights = buildInsights(a, data.categories);
  document.getElementById("insights").innerHTML = insights.length
    ? insights.map((i, idx) => `<article class="insight card${prevInsightTexts[idx] && prevInsightTexts[idx] !== i.text ? " flash-up" : ""}" style="--sector:${i.sector ? colorOf(i.sector) : "#8a94ad"}">
        <div class="insight-tag">${esc(i.tag)}</div>
        <h3>${esc(i.title)}</h3>
        <p>${esc(i.text)}</p>
        <button type="button" class="copy-insight" data-insight="${idx}">Copy insight</button>
      </article>`).join("")
    : `<p class="note">Insights need sector data, which this snapshot does not have.</p>`;
  document.querySelectorAll(".copy-insight").forEach((btn) => {
    btn.addEventListener("click", async () => {
      const text = insights[Number(btn.dataset.insight)]?.copy || "";
      try { await navigator.clipboard.writeText(text); btn.textContent = "Copied ✓"; }
      catch (_) { btn.textContent = "Copy blocked — select the text"; }
      setTimeout(() => { btn.textContent = "Copy insight"; }, 1800);
    });
  });

  const maxScore = Math.max(1, ...a.sectors.map((s) => Math.abs(s.score ?? 0)));
  document.getElementById("sectors").innerHTML = a.sectors.map((s, i) => {
    const c = colorOf(s.name);
    const scoreW = s.score === null ? 0 : Math.min(50, (Math.abs(s.score) / maxScore) * 50);
    return `<article class="sector card" style="--sector:${c}">
      <div class="sector-top">
        <span class="rank">#${i + 1}</span>
        <h3><span class="dot" aria-hidden="true"></span>${esc(s.name)}</h3>
        <span class="score ${cls(s.score)}" title="Rotation score = weighted 24h + 0.35 × weighted 7d">${fmtScore(s.score)}</span>
      </div>
      <div class="sector-mid">
        <div class="sector-stats">
          <div><span class="stat-v">${s.share.toFixed(1)}%</span><span class="stat-l">share</span></div>
          <div><span class="stat-v ${cls(s.w24)}">${fmtPct(s.w24)}</span><span class="stat-l">weighted 24h</span></div>
          <div><span class="stat-v ${cls(s.w7)}">${fmtPct(s.w7)}</span><span class="stat-l">weighted 7d</span></div>
          <div><span class="stat-v">${s.breadth === null ? "—" : s.breadth.toFixed(0) + "%"}</span><span class="stat-l">breadth</span></div>
        </div>
        <div class="sector-spark">${sparkSvg(s.spark, c, 150, 44)}<span class="hint">7d sector index</span></div>
      </div>
      <div class="score-bar" role="img" aria-label="Rotation score ${fmtScore(s.score)}">
        <i class="${cls(s.score)}" style="${s.score !== null && s.score < 0 ? `right:50%;width:${scoreW}%` : `left:50%;width:${scoreW}%`}"></i>
      </div>
      <div class="meta">${fmtUsd(s.mcap)} mcap · ${s.coins.length} coin${s.coins.length === 1 ? "" : "s"} · vol/mcap heat ${s.heat === null ? "—" : s.heat.toFixed(1) + "%"}</div>
      <div class="coins">${s.coins.slice(0, 6).map((coin) =>
        `<span class="chip">${esc(sym(coin))} <span class="${cls(coin.price_change_percentage_24h_in_currency)}">${fmtPct(coin.price_change_percentage_24h_in_currency)}</span></span>`).join("")}</div>
    </article>`;
  }).join("") || `<p class="note">No sector data in this snapshot.</p>`;

  document.getElementById("scatter").innerHTML = scatterSvg(a.sectors);

  const moverTable = (list, emptyText) => list.length
    ? `<table><thead><tr><th scope="col">Coin</th><th scope="col">Price</th><th scope="col">24h</th><th scope="col">7d</th><th scope="col">Mcap</th><th scope="col">7d trend</th></tr></thead><tbody>${
      list.map((coin) => `<tr><td><strong>${esc(sym(coin))}</strong> <span class="muted">${esc(coinName(coin))}</span></td>
        <td>${fmtPrice(coin.current_price)}</td>
        <td class="${cls(coin.price_change_percentage_24h_in_currency)}">${fmtPct(coin.price_change_percentage_24h_in_currency)}</td>
        <td class="${cls(coin.price_change_percentage_7d_in_currency)}">${fmtPct(coin.price_change_percentage_7d_in_currency)}</td>
        <td>${fmtUsd(coin.market_cap)}</td>
        <td>${sparkSvg(coin.sparkline_in_7d?.price, cls(coin.price_change_percentage_7d_in_currency) === "neg" ? "#ff6b7a" : "#14f195", 72, 24)}</td></tr>`).join("")}</tbody></table>`
    : `<p class="note">${emptyText}</p>`;
  document.getElementById("gainers").innerHTML = moverTable(a.gainers, "No tracked coin above the $5M floor is green in 24h — a genuinely red day.");
  document.getElementById("losers").innerHTML = moverTable(a.losers, "No tracked coin above the $5M floor is red in 24h — a genuinely green day.");

  const catById = new Map((Array.isArray(data.categories) ? data.categories : []).map((c) => [c.id, c]));
  const sectorByName = new Map(a.sectors.map((s) => [s.name, s]));
  document.getElementById("global").innerHTML =
    `<table><thead><tr><th scope="col">Sector</th><th scope="col">Solana 24h</th><th scope="col">Global 24h</th><th scope="col">Gap</th><th scope="col">Global mcap</th><th scope="col">Read</th></tr></thead><tbody>${
    GLOBAL_SECTORS.map(({ label, categoryId, sector }) => {
      const g = catById.get(categoryId), s = sectorByName.get(sector);
      const gw = num(g?.market_cap_change_24h), sw = s?.w24 ?? null;
      // A global category can jump when CoinGecko reclassifies a large fund/token;
      // a >25% category move is that artefact, not sector momentum — flag, don't fake a gap.
      const distorted = gw !== null && Math.abs(gw) > 25;
      const gap = !distorted && gw !== null && sw !== null ? sw - gw : null;
      const read = distorted ? "Global figure distorted (category reclassification) — gap n/a"
        : gap === null ? "No data"
        : gap > 0.5 ? "Solana leading" : gap < -0.5 ? "Solana lagging" : "Moving with global";
      return `<tr><td><span class="dot" style="--sector:${colorOf(sector)}" aria-hidden="true"></span>${label}</td>
        <td class="${cls(sw)}">${fmtPct(sw)}</td><td class="${cls(gw)}">${fmtPct(gw)}${distorted ? " ⚠" : ""}</td>
        <td class="${cls(gap)}">${gap === null ? "—" : fmtPct(gap)}</td>
        <td>${fmtUsd(g?.market_cap)}</td><td>${read}</td></tr>`;
    }).join("")}</tbody></table>`;

  const universeIds = new Set(a.universe.map((c) => c.id));
  const trendItems = (data.trending?.coins || []).map((x) => x?.item).filter(Boolean);
  const trend = trendItems.filter((i) => universeIds.has(i.id));
  document.getElementById("trending").innerHTML = !data.trending
    ? `<p class="note">Trending data unavailable in this snapshot (see partial-data note above).</p>`
    : trend.length
      ? `<div class="coins">${trend.map((i) => `<span class="chip trend-chip">${num(i.score) !== null ? `#${i.score + 1} ` : ""}<strong>${esc(i.name || i.id)}</strong> ${esc(String(i.symbol || "").toUpperCase())}</span>`).join("")}</div>`
      : `<p class="note">No Solana-ecosystem coins in CoinGecko's trending list right now — attention is elsewhere today. (Checked live, not a placeholder.)</p>`;

  const noteEl = document.getElementById("note");
  noteEl.value = buildNote(a, when);
  noteEl.style.height = "auto";
  noteEl.style.height = noteEl.scrollHeight + "px"; // whole note visible, no inner scroll
  prevMetrics = metrics;
  prevInsightTexts = insights.map((i) => i.text);
}

function showSkeleton() {
  document.getElementById("kpis").innerHTML = Array.from({ length: 4 },
    () => `<div class="kpi card skeleton" aria-hidden="true"><div class="sk sk-label"></div><div class="sk sk-value"></div><div class="sk sk-line"></div></div>`).join("");
  document.getElementById("sectors").innerHTML = Array.from({ length: 4 },
    () => `<div class="sector card skeleton" aria-hidden="true"><div class="sk sk-line"></div><div class="sk sk-line short"></div><div class="sk sk-line"></div></div>`).join("");
}

let loading = false;
const refreshState = {
  data: null, nextCoinsDue: 0, nextSlowDue: 0,
  backoffLevel: 0, backoffUntil: 0, started: false
};
function scheduleAfter(result, parts, manual) {
  const now = Date.now();
  if (result?.rateLimited) {
    refreshState.backoffLevel += 1;
    const delay = backoffDelayMs(refreshState.backoffLevel, result.retryAfter);
    refreshState.backoffUntil = now + delay;
    refreshState.nextCoinsDue = Math.max(refreshState.nextCoinsDue, refreshState.backoffUntil);
    refreshState.nextSlowDue = Math.max(refreshState.nextSlowDue, refreshState.backoffUntil + REFRESH.slowOffsetMs);
    return;
  }
  refreshState.backoffLevel = 0;
  refreshState.backoffUntil = 0;
  if (parts.coins)
    refreshState.nextCoinsDue = now + (result?.coinsOk || result?.ok ? REFRESH.coinsMs : 60000);
  if (parts.slow)
    refreshState.nextSlowDue = now + REFRESH.slowMs + (manual ? REFRESH.slowOffsetMs : 0);
}
async function refresh(parts, manual) {
  if (loading) return null;
  loading = true;
  const btn = document.getElementById("refresh");
  const input = document.getElementById("apiKey");
  const apiKey = input.value.trim();
  try { if (apiKey) localStorage.setItem("snr-key", apiKey); else localStorage.removeItem("snr-key"); } catch (_) {}
  if (manual) {
    btn.disabled = true; btn.textContent = "Fetching…";
    document.getElementById("status").textContent = "Fetching live CoinGecko data…";
  }
  if (!document.querySelector("#sectors .sector:not(.skeleton)")) showSkeleton();
  let result = null;
  try {
    const data = manual === "initial"
      ? await loadData(apiKey, false)
      : await fetchParts(apiKey, parts, refreshState.data || readCache());
    refreshState.data = data;
    render(data);
    result = {
      ok: true, coinsOk: data.coinsOk !== false && !data.staleCoins,
      rateLimited: !!data.rateLimited, retryAfter: data.retryAfter || null,
      cachedAt: data.cachedAt || null, fetchedAt: data.fetchedAt
    };
    if (manual === "initial" && data.cachedAt) {
      // Cached snapshot shown instantly; go live on the normal cadence from
      // the snapshot time (soon if it is already older than one cycle).
      const now = Date.now();
      refreshState.nextCoinsDue = Math.min(now + REFRESH.coinsMs, Math.max(now + 3000, data.cachedAt + REFRESH.coinsMs));
      refreshState.nextSlowDue = refreshState.nextCoinsDue + REFRESH.slowMs + REFRESH.slowOffsetMs;
      result.fromCache = true;
    }
  } catch (err) {
    result = { ok: false, coinsOk: false, rateLimited: err?.status === 429, retryAfter: err?.retryAfter || null };
    const cached = refreshState.data || readCache();
    if (cached?.coins) {
      refreshState.data = cached;
      render(cached);
      document.getElementById("status").textContent += ` · Live fetch failed: ${err.message}`;
    } else {
      document.getElementById("kpis").innerHTML = "";
      document.getElementById("sectors").innerHTML = "";
      document.getElementById("verdict").textContent = "Live scan failed — see the error below. No numbers are shown rather than invented ones.";
      const box = document.getElementById("error");
      box.classList.remove("hidden");
      box.innerHTML = `<strong>Could not load live data.</strong> ${esc(err.message)}<br>
        This app never invents numbers, so there is nothing to show yet.
        <button type="button" id="retry" class="retry">Retry</button>
        <span class="hint">or paste a free demo key above first.</span>`;
      document.getElementById("retry").addEventListener("click", () => main(true));
      document.getElementById("status").textContent = "No data loaded.";
    }
  } finally {
    loading = false;
    if (manual) { btn.disabled = false; btn.textContent = "↻ Refresh live data"; }
  }
  if (!result.fromCache) scheduleAfter(result, parts, !!manual);
  return result;
}
function main(force) {
  return refresh({ coins: true, slow: true }, force ? true : "initial");
}


/* Onchain Pulse loader — independent of the CoinGecko refresh cycle.
   Timeout + any error/bad shape: keep last good pools if we have them
   (labelled), otherwise hide the section. Never throws into the page. */
let pulseLoadedAt = 0;
async function loadPulse() {
  const section = document.getElementById("pulse");
  if (!section) return;
  const ctrl = typeof AbortController !== "undefined" ? new AbortController() : null;
  const timer = ctrl ? setTimeout(() => ctrl.abort(), 10000) : null;
  try {
    const res = await fetch(PULSE_URL, { headers: { Accept: "application/json" }, signal: ctrl?.signal });
    if (!res.ok) throw new Error("HTTP " + res.status);
    const pools = parsePools(await res.json(), 8);
    if (!pools.length) throw new Error("empty");
    pulseLoadedAt = Date.now();
    document.getElementById("pulseTakeaway").textContent = poolTakeaway(pools);
    document.getElementById("pulseGrid").innerHTML = pools.map((p) => {
      const tx = p.buys24h !== null && p.sells24h !== null
        ? `${p.buys24h.toLocaleString("en-US")} buys · ${p.sells24h.toLocaleString("en-US")} sells` : "—";
      const buyShare = p.buys24h !== null && p.sells24h !== null && (p.buys24h + p.sells24h) > 0
        ? Math.round((100 * p.buys24h) / (p.buys24h + p.sells24h)) : null;
      return `<article class="pool card">
        <div class="pool-top"><h3>${esc(p.name)}</h3><span class="pool-dex">${esc(p.dex)}</span></div>
        <div class="pool-change ${cls(p.change24h)}">${fmtPct(p.change24h)} <span class="pool-change-l">24h</span></div>
        <div class="pool-stats">
          <div><span class="stat-v">${fmtUsd(p.liquidity)}</span><span class="stat-l">liquidity</span></div>
          <div><span class="stat-v">${fmtUsd(p.volume24h)}</span><span class="stat-l">24h volume</span></div>
          <div><span class="stat-v">${fmtAge(p.createdAt)}</span><span class="stat-l">pool age</span></div>
          <div><span class="stat-v">${buyShare === null ? "—" : buyShare + "% buys"}</span><span class="stat-l">buy pressure</span></div>
        </div>
        <div class="meta">${esc(tx)} in 24h</div>
      </article>`;
    }).join("");
    document.getElementById("pulseStatus").textContent =
      `Live onchain data · updated ${new Date(pulseLoadedAt).toLocaleTimeString()} · refreshes every 2 min`;
    section.classList.remove("hidden");
  } catch (_) {
    if (pulseLoadedAt) {
      document.getElementById("pulseStatus").textContent =
        `Onchain refresh failed — showing pools from ${new Date(pulseLoadedAt).toLocaleTimeString()}`;
    } else section.classList.add("hidden");
  } finally { if (timer) clearTimeout(timer); }
}

if (typeof document !== "undefined") {
  try { document.getElementById("apiKey").value = localStorage.getItem("snr-key") || ""; } catch (_) {}
  document.getElementById("refresh").addEventListener("click", () => main(true));
  document.getElementById("apiKey").addEventListener("keydown", (e) => { if (e.key === "Enter") main(true); });
  document.getElementById("copyNote").addEventListener("click", async (e) => {
    const note = document.getElementById("note");
    const done = () => {
      e.target.textContent = "Copied ✓";
      document.getElementById("copyStatus").textContent = "Market note copied to clipboard.";
      setTimeout(() => { e.target.textContent = "Copy note"; document.getElementById("copyStatus").textContent = ""; }, 1800);
    };
    try { await navigator.clipboard.writeText(note.value); done(); }
    catch (_) {
      note.focus(); note.select();
      let ok = false;
      try { ok = document.execCommand("copy"); } catch (_) {}
      if (ok) done();
      else document.getElementById("copyStatus").textContent = "Copy blocked by the browser — the note is selected, press Ctrl/Cmd+C.";
    }
  });
  /* Smart live refresh scheduler (1s tick):
     coins every 30s, categories+trending every 120s offset by 15s,
     paused while the tab is hidden, progressive backoff on 429.
     Steady state 3 CoinGecko calls/min — same total as the old 60s scheme. */
  const autoEl = document.getElementById("autoRefresh");
  const agoSec = (at) => Math.max(0, Math.round((Date.now() - at) / 1000));
  function tickText() {
    if (!autoEl) return;
    const now = Date.now();
    const fetchedAt = refreshState.data?.fetchedAt;
    const updated = fetchedAt ? `updated ${agoSec(fetchedAt)}s ago` : "loading";
    if (document.hidden) { autoEl.textContent = `Auto-refresh paused (tab hidden) · ${updated}`; return; }
    if (loading) { autoEl.textContent = `Auto-refresh on · updating… · ${updated}`; return; }
    if (refreshState.backoffUntil > now) {
      autoEl.textContent = `Rate-limited by CoinGecko · showing last good data · ${updated} · retry in ${Math.ceil((refreshState.backoffUntil - now) / 1000)}s`;
      return;
    }
    const nextIn = refreshState.nextCoinsDue
      ? Math.max(0, Math.ceil((refreshState.nextCoinsDue - now) / 1000)) : REFRESH.coinsMs / 1000;
    autoEl.textContent = `Live · ${updated} · next update in ${nextIn}s · coins every 30s`;
  }
  setInterval(() => {
    tickText();
    if (document.hidden || loading || !refreshState.started) return;
    const now = Date.now();
    if (refreshState.backoffUntil > now) return;
    const parts = {
      coins: refreshState.nextCoinsDue > 0 && now >= refreshState.nextCoinsDue,
      slow: refreshState.nextSlowDue > 0 && now >= refreshState.nextSlowDue
    };
    if (parts.coins || parts.slow) refresh(parts, false).then(tickText);
  }, 1000);
  document.addEventListener("visibilitychange", () => {
    tickText();
    if (document.hidden || loading || !refreshState.started) return;
    const now = Date.now();
    if (refreshState.backoffUntil > now) return;
    // Back in view: refresh immediately if the coins data is stale.
    const fetchedAt = refreshState.data?.fetchedAt || 0;
    const parts = {
      coins: now - fetchedAt >= REFRESH.coinsMs || now >= refreshState.nextCoinsDue,
      slow: refreshState.nextSlowDue > 0 && now >= refreshState.nextSlowDue
    };
    if (parts.coins || parts.slow) refresh(parts, false).then(tickText);
  });
  main(false).then(() => { refreshState.started = true; tickText(); });
  /* Onchain Pulse runs on its own slow cadence, paused while hidden. */
  loadPulse();
  setInterval(() => { if (!document.hidden) loadPulse(); }, PULSE_MS);
  document.addEventListener("visibilitychange", () => {
    if (!document.hidden && Date.now() - pulseLoadedAt >= PULSE_MS) loadPulse();
  });
}
if (typeof module !== "undefined") module.exports = { REFRESH, backoffDelayMs, parsePools, poolTakeaway, fmtAge, dexLabel, PULSE_URL, PULSE_MS, analyse, buildNote, buildInsights, isExcluded, sectorOf, weightedChange, sectorSpark, esc, sparkSvg, fmtUsd, fmtPrice, fmtPct, fmtScore, SECTOR_MAP };
