# Superteam Earn submission text — CoinGecko Long Tail: Analytics, Data & Media

**Project name:** Solana Narrative Radar

**One-liner:** A live sector-rotation dashboard that shows which Solana narratives (DeFi, DePIN, AI, memecoins, RWA, payments) are gaining or losing share right now — computed from CoinGecko data, with an auto-written daily market note.

**Live demo:** <DEPLOYED_URL_HERE>
**GitHub repo:** <GITHUB_REPO_URL_HERE>
**Demo video (≤3 min):** <VIDEO_URL_HERE>

## What I built

CoinGecko's raw `solana-ecosystem` category is dominated by stablecoins, wrapped BTC and tokenized stocks, so the real narrative rotation inside Solana is invisible. Solana Narrative Radar fixes that:

- Pulls the top 250 `solana-ecosystem` coins live from the CoinGecko API (`/coins/markets` with 24h/7d changes), excludes stablecoins/wrapped/tokenized stocks with a documented list, and groups coins into Solana sectors via a transparent curated map.
- A "Right now" verdict banner naming the rotation leader and laggard, then a ranked rotation leaderboard: per sector, share of Solana market cap, market-cap-weighted 24h/7d momentum, breadth (% green), volume/market-cap heat, a rotation score (weighted 24h + 0.35 × weighted 7d) with diverging score bars, and a market-cap-weighted 7d sector-index sparkline built from CoinGecko sparklines. SOL is the benchmark sector, with its own sparkline KPI and a breadth gauge.
- A share-vs-momentum bubble map (sector share × rotation score, bubble = market cap) so "big and accelerating" vs "small early narrative" is visible at a glance.
- “Solana vs global sector” table using CoinGecko `/coins/categories` with an explicit gap column, so readers can separate Solana-specific rotation from global sector beta.
- Top gainers/losers (≥$5M mcap floor) and Solana names currently in CoinGecko `/search/trending`.
- An auto-written market note generated only from the computed numbers — copy-paste ready for newsletters/threads, every figure traceable to the dashboard.

## How CoinGecko API is used

Core data source for every number: `/coins/markets?category=solana-ecosystem` (universe, momentum, breadth, movers), `/coins/categories` (global sector comparison), `/search/trending` (attention check). Supports a free demo key via `x-cg-demo-api-key`; works keyless at public rate limits; endpoints fail independently with a visible partial-data warning; caches 5 minutes with labelled age; on core API failure it shows an error with retry instead of fabricated data.

## How Solana is used

The universe is CoinGecko's Solana-ecosystem category; SOL is the benchmark; sectors are Solana-native narratives (Solana DeFi, liquid staking, DePIN, memecoins, RWA, payments, infrastructure). The product's entire question — where is money/attention rotating *inside Solana* — only exists because of Solana's ecosystem data.

## Run it

Static site, no build: `python3 -m http.server 8000` and open localhost:8000. Optional free CoinGecko demo key via the page key box (`.env.example` documents the credential; no real keys in repo).

Data by CoinGecko. Not financial advice.
