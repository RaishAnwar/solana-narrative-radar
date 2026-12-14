# Demo video script — Solana Narrative Radar (≤ 3 minutes)

Record screen + voice (English or Hinglish voiceover is fine; keep numbers in English).
Before recording: deploy the site (or run `python3 -m http.server 8000`), paste a free
CoinGecko demo key into the page so refresh is instant, and take the 2 README screenshots
from the same live screen.

**0:00–0:25 — The problem**
> "If you open CoinGecko's Solana ecosystem category, the top is USDT, USDC, wrapped Bitcoin and tokenized stocks. The actual story — which Solana narrative is money rotating into today — is invisible. I built Solana Narrative Radar to fix that."
Show: CoinGecko solana-ecosystem category page, scroll the top rows.

**0:25–1:10 — Sector rotation (the core)**
> "The app pulls the top 250 Solana-ecosystem coins live from the CoinGecko API, excludes stablecoins, wrapped assets and tokenized stocks, and groups the rest into sectors — DeFi, DePIN, AI, memecoins, RWA, payments. Each sector shows its share of Solana, market-cap-weighted 24-hour and 7-day momentum, breadth, and a rotation score."
Show: the "Right now" verdict banner, KPI row with SOL sparkline and breadth gauge, then the ranked sector cards with 7d sector-index sparklines and diverging score bars; point at the rotation leader and SOL benchmark. Then scroll to the share-vs-momentum bubble map: "big and accelerating is top-right." Read the real numbers on screen — do not script figures in advance.

**1:10–1:45 — Solana vs global + movers**
> "This table answers: is Solana's DePIN moving because Solana is strong, or because DePIN globally is moving? Global sector data also comes from CoinGecko categories. Below that, top gainers and losers with a 5-million-dollar market-cap floor so illiquid noise doesn't fake a story, plus which Solana coins are trending on CoinGecko right now."
Show: global comparison table with the gap column, gainers/losers with mini sparklines, trending chips (or the honest "none trending" state).

**1:45–2:30 — Auto-written market note (media angle)**
> "For creators and newsletter writers, the app auto-writes the daily note from these exact numbers — rotation leader, laggard, biggest movers. One click to copy. Every figure is traceable to the tables above it."
Show: note textarea, click Copy.

**2:30–3:00 — Honesty + close**
> "Methodology is on the page and in the README: exclusion list, sector map, formulas. If the API is rate-limited, it shows an error instead of fake data. It's a static site — judges can run it in one minute from the README. Data by CoinGecko. Thanks for watching."
Show: methodology section, README run commands, GitHub repo.

## Screenshot checklist (for README / listing)
1. `screenshots/01-rotation-leaderboard.png` — verdict banner + KPI row + top sector cards, live numbers visible.
2. `screenshots/02-share-momentum-map.png` — share vs momentum bubble map.
3. `screenshots/03-market-note.png` — auto-written note + copy button.
4. Optional `screenshots/04-global-vs-solana.png` — comparison table with gap column.
