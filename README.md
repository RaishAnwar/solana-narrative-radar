# 🛰️ Solana Narrative Radar

**Which Solana sectors are gaining share right now — and is it Solana strength or just the global sector moving?**

Solana Narrative Radar turns CoinGecko market data into a sector-rotation dashboard for the Solana ecosystem: DeFi, Staking/LST, DePIN, AI, Memecoins, RWA, Payments, Infrastructure and Gaming/Consumer. For each sector it computes share of Solana market cap, market-cap-weighted 24h/7d momentum, breadth (% of coins green), volume/market-cap heat and a transparent **rotation score**. On top of the tables, a **Narrative Shift** layer auto-writes plain-English insight cards from the same live numbers — who leads rotation and which coin drives it, who is gaining/losing share, the breadth regime, and where Solana beats its global sector — each copy-ready for a thread or recap, plus a full auto-written market note. An **Onchain Pulse** section adds live onchain truth from GeckoTerminal (CoinGecko's onchain product): Solana's trending DEX pools with liquidity, 24h volume, buy/sell pressure and pool age, summarised in one plain-English read.

Built for the Superteam Earn CoinGecko **“Long Tail: Analytics, Data & Media”** track.

**Live demo:** https://raishanwar.github.io/solana-narrative-radar/

![Rotation leaderboard](screenshots/01-rotation-leaderboard.png)
![Share vs momentum map](screenshots/02-share-momentum-map.png)
![Solana vs global sectors](screenshots/04-global-vs-solana.png)
![Auto-written market note](screenshots/03-market-note.png)

## Why this exists (the insight)

CoinGecko's raw `solana-ecosystem` category is dominated by stablecoins (USDT/USDC alone), wrapped BTC and tokenized stocks. Sorted by market cap, the "Solana ecosystem" looks like a dollar market — the actual narrative rotation (is money moving into DePIN? out of memecoins? into RWA?) is invisible.

This app fixes that with an explicit, documented exclusion list and a transparent sector map, so a reader can answer in ten seconds: *where is Solana attention/money rotating today, how broad is the move, and is Solana leading or lagging the same sector globally?*

## Run it (judges: 60 seconds)

No build step, no backend, no dependencies.

```bash
git clone https://github.com/RaishAnwar/solana-narrative-radar
cd solana-narrative-radar
python3 -m http.server 8000
# open http://localhost:8000
```

Or deploy the folder as-is to any static host (GitHub Pages, Netlify, Vercel, Cloudflare Pages).

### Optional: free CoinGecko demo API key

The app works keyless against CoinGecko's public endpoints (lower rate limits). Smart refresh keeps it live without hammering the free API: coins/markets every 30s, categories + trending every 120s staggered by 15s (3 calls/min steady state), paused while the tab is hidden, with progressive 60s→120s backoff on HTTP 429 that keeps the last good data on screen, age-labelled. For reliable refreshes, get a **free demo key** at <https://www.coingecko.com/en/api> and either:

paste it into the key box on the page (stored only in your browser `localStorage`, never sent anywhere except CoinGecko's API header). See `.env.example` for the credential name; a static site has no server-side env, so no key ever lives in this repo.

## How CoinGecko API is used

CoinGecko data is the core of the product — every number on the page comes from these live calls:

| Endpoint | What it powers |
|---|---|
| `GET /coins/markets?vs_currency=usd&category=solana-ecosystem&per_page=250&price_change_percentage=24h,7d&sparkline=true` | The Solana universe: prices, market caps, volumes, 24h/7d changes and 7d sparklines for sector share, weighted momentum, breadth, rotation scores, sector index sparklines, top gainers/losers |
| `GET /coins/categories` | Global sector market caps + 24h change (DePIN, AI, RWA, Meme, Payment Solutions, DeFi) for the “Solana vs global sector” comparison |
| `GET /search/trending` | Which Solana-ecosystem coins are in CoinGecko's trending list right now |
| `GET api.geckoterminal.com/api/v2/networks/solana/trending_pools` (GeckoTerminal, CoinGecko's onchain product; keyless) | Onchain Pulse: trending Solana DEX pools — pair, DEX, liquidity, 24h volume, buys/sells, pool age, 24h change. Isolated: if this feed fails the section hides and the dashboard is unaffected |

Demo keys are sent as the `x-cg-demo-api-key` header. The three endpoints are fetched independently: if only trending or categories fail (e.g. rate limit), the dashboard still renders with a visible partial-data warning instead of dying. Responses are cached in `localStorage` for 5 minutes; cached views are labelled with their age. **If the core markets call fails and no cache exists, the app shows an error with retry — it never fabricates data.**

## How Solana is used

Solana is the subject and the universe of the analysis, not a logo:

- The coin universe is CoinGecko's **`solana-ecosystem`** category (top 250 by market cap).
- **SOL itself is the benchmark sector** every narrative is measured against.
- Sectors are Solana-native narratives (Solana DeFi, liquid staking, Solana DePIN, Solana memecoins, tokenized RWA on Solana, Solana payments/infrastructure), via a transparent hand-curated id→sector map in `app.js` (`SECTOR_MAP`). Unmapped coins are shown honestly as “Other Solana”.
- The “Solana vs global” table separates Solana-specific rotation from global sector beta.
- **Onchain Pulse** reads actual Solana DEX pool activity (GeckoTerminal trending pools) — where onchain trading is happening right now, not just what prices did.

## Methodology (so the numbers can be trusted)

- **Exclusions:** stablecoins, wrapped/bridged BTC/ETH/SOL, and tokenized stocks (xStocks) are excluded — they are the majority of raw category market cap and move ~0%, hiding rotation. The full list is in `app.js` (`EXCLUDE_IDS`, `EXCLUDE_PATTERNS`).
- **Weighted momentum:** sector 24h/7d change is market-cap-weighted, so a $50M coin pumping doesn't fake a sector move.
- **Rotation score** = weighted 24h change + 0.35 × weighted 7d change (rewards moves that persist beyond one day).
- **Breadth** = % of sector coins green in 24h (a one-coin move scores low breadth).
- **Movers** require ≥ $5M market cap to avoid illiquid noise; gainers/losers only list coins actually green/red.
- **Share vs momentum map** plots sector share (sqrt scale, so small sectors stay visible) against rotation score, bubble size = market cap.
- **Sector sparklines** are market-cap-weighted indexes of member coins' 7d CoinGecko sparklines (start = 100); coins without a full 7d series are excluded from the index, not padded.
- **Breadth** counts only coins with a reported 24h change in the denominator.
- **Narrative-shift insights:** driver = coin contributing most percentage points to its sector's weighted 24h move; 24h share change is approximated from weighted sector vs universe moves and labelled approximate; signal strength is |rotation score| ≥ 3 strong, ≥ 1.5 moderate, else weak; distorted global category figures (>25% move, reclassification artefact) are never used for a gap.
- **Onchain Pulse** refreshes every 2 minutes on its own cadence (paused while the tab is hidden), adds zero load to the CoinGecko main API, and hides itself on any feed failure rather than showing stale or invented pools. Buy pressure = buys ÷ (buys + sells) over 24h; trending pools skew to fresh volatile launches, so liquidity and pool age are always shown.
- The auto-written note uses only figures computed above — every sentence is traceable to a table on the page. Not financial advice.

## Project structure

```
index.html          page structure
styles.css          styling (no framework)
app.js              data fetching, sector analysis, rendering, note generator
.env.example        documents the optional credential (static site: not read at runtime)
DEMO_SCRIPT.md      3-minute demo video script
SUBMISSION.md       Superteam Earn submission text
screenshots/        dashboard screenshots for the listing
tests/              node tests (node tests/insights.test.js)
```

## Attribution

Market data by [CoinGecko](https://www.coingecko.com); onchain pool data by [GeckoTerminal](https://www.geckoterminal.com) (CoinGecko). This project is not affiliated with CoinGecko or Solana. Not financial advice.
