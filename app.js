"use strict";
/* Solana Narrative Radar — live CoinGecko sector rotation for the Solana ecosystem.
   No fabricated data: on API failure we show an error or a labelled cached snapshot. */

const API = "https://api.coingecko.com/api/v3";
const CACHE_KEY = "snr-cache-v1";
const CACHE_TTL_MS = 5 * 60 * 1000;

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
const EXCLUDE_PATTERNS = [/xstock/, /tokenized-stock/, /tokenized-etf/, /-usd$.*stable/];

const GLOBAL_SECTORS = [
  { label: "DePIN", categoryId: "depin", sector: "DePIN" },
  { label: "AI", categoryId: "artificial-intelligence", sector: "AI" },
  { label: "RWA", categoryId: "real-world-assets-rwa", sector: "RWA" },
  { label: "Memecoins", categoryId: "meme-token", sector: "Memecoins" },
  { label: "Payments", categoryId: "payment-solutions", sector: "Payments" },
  { label: "DeFi", categoryId: "decentralized-finance-defi", sector: "DeFi" }
];

function isExcluded(coin) {
  return EXCLUDE_IDS.has(coin.id) || EXCLUDE_PATTERNS.some((re) => re.test(coin.id));
}
function sectorOf(coin) {
  if (coin.id === "solana") return "SOL (benchmark)";
  return SECTOR_MAP[coin.id] || "Other Solana";
}
function weightedChange(coins, field) {
  let num = 0, den = 0;
  for (const c of coins) {
    const v = c[field];
    if (typeof v === "number" && c.market_cap > 0) { num += v * c.market_cap; den += c.market_cap; }
  }
  return den ? num / den : null;
}
function analyse(coins) {
  const universe = coins.filter((c) => !isExcluded(c) && c.market_cap > 0);
  const total = universe.reduce((s, c) => s + c.market_cap, 0);
  const bySector = new Map();
  for (const c of universe) {
    const s = sectorOf(c);
    if (!bySector.has(s)) bySector.set(s, []);
    bySector.get(s).push(c);
  }
  const sectors = [...bySector.entries()].map(([name, list]) => {
    const mcap = list.reduce((s, c) => s + c.market_cap, 0);
    const w24 = weightedChange(list, "price_change_percentage_24h_in_currency");
    const w7 = weightedChange(list, "price_change_percentage_7d_in_currency");
    const green = list.filter((c) => (c.price_change_percentage_24h_in_currency || 0) > 0).length;
    return {
      name, coins: list.sort((a, b) => b.market_cap - a.market_cap), mcap,
      share: total ? (mcap / total) * 100 : 0,
      w24, w7,
      score: (w24 ?? 0) + 0.35 * (w7 ?? 0),
      breadth: list.length ? (green / list.length) * 100 : 0,
      volume: list.reduce((s, c) => s + (c.total_volume || 0), 0)
    };
  }).sort((a, b) => b.score - a.score);
  const sol = universe.find((c) => c.id === "solana") || null;
  const movers = universe.filter((c) => c.market_cap >= 5e6 && typeof c.price_change_percentage_24h_in_currency === "number");
  const gainers = [...movers].sort((a, b) => b.price_change_percentage_24h_in_currency - a.price_change_percentage_24h_in_currency).slice(0, 8);
  const losers = [...movers].sort((a, b) => a.price_change_percentage_24h_in_currency - b.price_change_percentage_24h_in_currency).slice(0, 8);
  const greenAll = universe.filter((c) => (c.price_change_percentage_24h_in_currency || 0) > 0).length;
  return { universe, total, sectors, sol, gainers, losers,
           breadth: universe.length ? (greenAll / universe.length) * 100 : 0,
           volume: universe.reduce((s, c) => s + (c.total_volume || 0), 0) };
}
function buildNote(a, when) {
  const top = a.sectors.filter((s) => s.name !== "SOL (benchmark)")[0];
  const bottom = a.sectors.filter((s) => s.name !== "SOL (benchmark)").slice(-1)[0];
  const g = a.gainers[0], l = a.losers[0];
  const lines = [
    `Solana Narrative Radar — ${when}`,
    `SOL is ${fmtPct(a.sol?.price_change_percentage_24h_in_currency)} in 24h (${fmtPct(a.sol?.price_change_percentage_7d_in_currency)} in 7d) at ${fmtUsd(a.sol?.current_price)}. The tracked Solana universe (ex-stablecoins/wrapped) sits at ${fmtUsd(a.total)} market cap with ${a.breadth.toFixed(0)}% of coins green today.`,
    top ? `Rotation leader: ${top.name} — ${top.share.toFixed(1)}% of Solana share, ${fmtPct(top.w24)} weighted 24h, ${fmtPct(top.w7)} weighted 7d, ${top.breadth.toFixed(0)}% breadth. Largest names: ${top.coins.slice(0, 3).map((c) => c.symbol.toUpperCase()).join(", ")}.` : "",
    bottom ? `Lagging: ${bottom.name} — ${fmtPct(bottom.w24)} weighted 24h despite holding ${bottom.share.toFixed(1)}% share.` : "",
    g && l ? `Biggest mover up: ${g.name} (${g.symbol.toUpperCase()}) ${fmtPct(g.price_change_percentage_24h_in_currency)}. Biggest down: ${l.name} (${l.symbol.toUpperCase()}) ${fmtPct(l.price_change_percentage_24h_in_currency)}.` : "",
    `Data: CoinGecko solana-ecosystem category, stablecoins/wrapped/tokenized stocks excluded. Not financial advice.`
  ];
  return lines.filter(Boolean).join("\n\n");
}
const fmtUsd = (v) => v == null ? "—" : v >= 1e9 ? "$" + (v / 1e9).toFixed(2) + "B"
  : v >= 1e6 ? "$" + (v / 1e6).toFixed(1) + "M" : "$" + Number(v).toLocaleString("en-US", { maximumFractionDigits: 2 });
const fmtPct = (v) => v == null ? "—" : (v >= 0 ? "+" : "") + v.toFixed(2) + "%";
const cls = (v) => v == null ? "" : v >= 0 ? "pos" : "neg";
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (m) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[m]));

async function cgFetch(path, apiKey) {
  const headers = apiKey ? { "x-cg-demo-api-key": apiKey } : {};
  const res = await fetch(API + path, { headers });
  if (res.status === 429) throw new Error("CoinGecko rate limit hit (HTTP 429). Add a free demo API key above or wait a minute and refresh.");
  if (!res.ok) throw new Error(`CoinGecko API error HTTP ${res.status} on ${path}`);
  return res.json();
}

async function loadData(apiKey, force) {
  try {
    const cached = JSON.parse(localStorage.getItem(CACHE_KEY) || "null");
    if (!force && cached && Date.now() - cached.at < CACHE_TTL_MS) return { ...cached.data, cachedAt: cached.at };
  } catch (_) { /* cache is best-effort */ }
  const [coins, categories, trending] = await Promise.all([
    cgFetch("/coins/markets?vs_currency=usd&category=solana-ecosystem&order=market_cap_desc&per_page=250&page=1&price_change_percentage=24h,7d", apiKey),
    cgFetch("/coins/categories", apiKey),
    cgFetch("/search/trending", apiKey)
  ]);
  const data = { coins, categories, trending, fetchedAt: Date.now() };
  try { localStorage.setItem(CACHE_KEY, JSON.stringify({ at: Date.now(), data })); } catch (_) {}
  return data;
}

function render(data) {
  const a = analyse(data.coins);
  const when = new Date(data.fetchedAt || Date.now()).toLocaleString();
  document.getElementById("status").textContent =
    (data.cachedAt ? `Showing cached snapshot from ${new Date(data.cachedAt).toLocaleTimeString()} (refresh for live). ` : "Live data. ") +
    `Updated ${when} · ${a.universe.length} Solana coins tracked`;
  document.getElementById("error").classList.add("hidden");

  document.getElementById("kpis").innerHTML = [
    ["SOL price", fmtUsd(a.sol?.current_price), `${fmtPct(a.sol?.price_change_percentage_24h_in_currency)} 24h · ${fmtPct(a.sol?.price_change_percentage_7d_in_currency)} 7d`, a.sol?.price_change_percentage_24h_in_currency],
    ["Solana universe mcap", fmtUsd(a.total), "ex-stablecoins / wrapped / xStocks", null],
    ["Breadth (24h green)", a.breadth.toFixed(0) + "%", `of ${a.universe.length} tracked coins`, a.breadth - 50],
    ["24h volume", fmtUsd(a.volume), "across tracked universe", null]
  ].map(([label, value, delta, sign]) =>
    `<div class="kpi"><div class="label">${label}</div><div class="value">${value}</div><div class="delta ${cls(sign)}">${delta}</div></div>`).join("");

  document.getElementById("sectors").innerHTML = a.sectors.map((s) => `
    <article class="sector">
      <div class="sector-head"><h3>${esc(s.name)}</h3>
        <span class="score ${cls(s.score)}">rotation ${s.score >= 0 ? "+" : ""}${s.score.toFixed(2)}</span></div>
      <div class="bar"><i style="width:${Math.min(100, s.share).toFixed(1)}%"></i></div>
      <div class="meta">${s.share.toFixed(1)}% of Solana share · ${fmtUsd(s.mcap)} mcap · weighted
        <span class="${cls(s.w24)}">${fmtPct(s.w24)} 24h</span> ·
        <span class="${cls(s.w7)}">${fmtPct(s.w7)} 7d</span> ·
        breadth ${s.breadth.toFixed(0)}% · vol/mcap ${s.mcap ? (100 * s.volume / s.mcap).toFixed(1) : "—"}% · ${s.coins.length} coins</div>
      <div class="coins">${s.coins.slice(0, 6).map((c) =>
        `<span class="chip">${esc(c.symbol.toUpperCase())} <span class="${cls(c.price_change_percentage_24h_in_currency)}">${fmtPct(c.price_change_percentage_24h_in_currency)}</span></span>`).join("")}</div>
    </article>`).join("");

  const moverTable = (list) => `<table><tr><th>Coin</th><th>Price</th><th>24h</th><th>7d</th><th>Mcap</th></tr>${
    list.map((c) => `<tr><td>${esc(c.name)} (${esc(c.symbol.toUpperCase())})</td><td>${fmtUsd(c.current_price)}</td>
      <td class="${cls(c.price_change_percentage_24h_in_currency)}">${fmtPct(c.price_change_percentage_24h_in_currency)}</td>
      <td class="${cls(c.price_change_percentage_7d_in_currency)}">${fmtPct(c.price_change_percentage_7d_in_currency)}</td>
      <td>${fmtUsd(c.market_cap)}</td></tr>`).join("")}</table>`;
  document.getElementById("gainers").innerHTML = moverTable(a.gainers);
  document.getElementById("losers").innerHTML = moverTable(a.losers);

  const catById = new Map((data.categories || []).map((c) => [c.id, c]));
  const sectorByName = new Map(a.sectors.map((s) => [s.name, s]));
  document.getElementById("global").innerHTML =
    `<table><tr><th>Sector</th><th>Solana weighted 24h</th><th>Global sector 24h</th><th>Global mcap</th><th>Read</th></tr>${
    GLOBAL_SECTORS.map(({ label, categoryId, sector }) => {
      const g = catById.get(categoryId), s = sectorByName.get(sector);
      const read = !s || !g || g.market_cap_change_24h == null ? "—"
        : s.w24 > g.market_cap_change_24h + 0.5 ? "Solana leading"
        : s.w24 < g.market_cap_change_24h - 0.5 ? "Solana lagging" : "Moving with global";
      return `<tr><td>${label}</td><td class="${cls(s?.w24)}">${fmtPct(s?.w24)}</td>
        <td class="${cls(g?.market_cap_change_24h)}">${fmtPct(g?.market_cap_change_24h)}</td>
        <td>${fmtUsd(g?.market_cap)}</td><td>${read}</td></tr>`;
    }).join("")}</table>`;

  const universeIds = new Set(a.universe.map((c) => c.id));
  const trend = (data.trending?.coins || []).map((x) => x.item).filter((i) => universeIds.has(i.id));
  document.getElementById("trending").innerHTML = trend.length
    ? `<div class="coins">${trend.map((i) => `<span class="chip">#${i.score + 1} ${esc(i.name)} (${esc(i.symbol)})</span>`).join("")}</div>`
    : `<p class="note">No Solana-ecosystem coins in CoinGecko's trending list right now — attention is elsewhere today. (Checked live, not a placeholder.)</p>`;

  document.getElementById("note").value = buildNote(a, when);
}

async function main(force) {
  const input = document.getElementById("apiKey");
  const apiKey = input.value.trim() || (window.SNR_CONFIG && window.SNR_CONFIG.coingeckoDemoKey) || "";
  if (apiKey) localStorage.setItem("snr-key", apiKey);
  document.getElementById("status").textContent = "Fetching live CoinGecko data…";
  try {
    render(await loadData(apiKey, force));
  } catch (err) {
    let cached = null;
    try { cached = JSON.parse(localStorage.getItem(CACHE_KEY) || "null"); } catch (_) {}
    if (cached) {
      render({ ...cached.data, cachedAt: cached.at });
      document.getElementById("status").textContent += ` · Live fetch failed: ${err.message}`;
    } else {
      const box = document.getElementById("error");
      box.classList.remove("hidden");
      box.innerHTML = `<b>Could not load live data.</b> ${esc(err.message)}<br>
        This app never invents numbers, so there is nothing to show yet. Get a free demo key at
        <a href="https://www.coingecko.com/en/api" target="_blank" rel="noopener">coingecko.com/en/api</a>,
        paste it above, and refresh.`;
      document.getElementById("status").textContent = "No data loaded.";
    }
  }
}

if (typeof document !== "undefined") {
  document.getElementById("apiKey").value = localStorage.getItem("snr-key") || "";
  document.getElementById("refresh").addEventListener("click", () => main(true));
  document.getElementById("copyNote").addEventListener("click", async (e) => {
    await navigator.clipboard.writeText(document.getElementById("note").value);
    e.target.textContent = "Copied ✓"; setTimeout(() => (e.target.textContent = "Copy note"), 1500);
  });
  main(false);
}
if (typeof module !== "undefined") module.exports = { analyse, buildNote, isExcluded, sectorOf, SECTOR_MAP };
