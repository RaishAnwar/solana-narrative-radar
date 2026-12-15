"use strict";
/* Narrative-shift insight tests. Run: node tests/insights.test.js */
const assert = require("node:assert");
const { analyse, buildInsights, buildNote, fmtPrice } = require("../app.js");

const coin = (id, symbol, mcap, ch24, ch7, vol = 1e6) => ({
  id, symbol, name: id, market_cap: mcap, total_volume: vol,
  current_price: 1.5,
  price_change_percentage_24h_in_currency: ch24,
  price_change_percentage_7d_in_currency: ch7,
  sparkline_in_7d: { price: Array.from({ length: 168 }, (_, i) => 1 + i / 1000) }
});

const coins = [
  coin("solana", "sol", 80e9, 2, 5),
  coin("render-token", "render", 4e9, 10, 20),   // DePIN driver
  coin("grass", "grass", 1e9, 4, 6),
  coin("bonk", "bonk", 2e9, -8, -15),           // Memecoins lagging
  coin("dogwifcoin", "wif", 1e9, -6, -10),
  coin("tether", "usdt", 100e9, 0, 0),          // excluded stablecoin
  coin("tiny-unknown", "tiny", 3e6, null, null) // missing fields, unmapped
];
const a = analyse(coins);
assert.strictEqual(a.excludedCount, 1, "stablecoin excluded");
assert.ok(a.universeW24 !== null, "universe weighted 24h computed");

const depin = a.sectors.find((s) => s.name === "DePIN");
assert.strictEqual(depin.driver.coin.id, "render-token", "driver is biggest contributor");
assert.ok(Math.abs(depin.driver.contribution - 8) < 1e-9, "contribution = 0.8 x 10pp = 8pp");
assert.ok(depin.shareDelta > 0, "outperforming sector gains share");
const meme = a.sectors.find((s) => s.name === "Memecoins");
assert.ok(meme.shareDelta < 0, "underperforming sector loses share");

const categories = [
  { id: "depin", market_cap: 30e9, market_cap_change_24h: 3 },
  { id: "meme-token", market_cap: 60e9, market_cap_change_24h: 40 } // distorted, must be skipped
];
const insights = buildInsights(a, categories);
assert.strictEqual(insights.length, 4, "leader + share + regime + global cards");
assert.match(insights[0].title, /DePIN is leading/);
assert.match(insights[0].text, /RENDER/, "driver named in card");
assert.match(insights[1].title, /gaining share/);
assert.match(insights[3].text, /Biggest lead: Solana DePIN/);
assert.ok(!insights.some((i) => /Memecoins \+40|global Memecoins \+40/.test(i.text)),
  "distorted global figure never used for a gap");
assert.ok(insights.every((i) => i.copy.includes("Not financial advice")), "copy text carries disclaimer");
assert.ok(!JSON.stringify(insights).includes("NaN"), "no NaN in insights");

// Edge cases: empty / broken input must not throw or invent.
assert.deepStrictEqual(buildInsights(analyse([]), []), []);
assert.deepStrictEqual(buildInsights(analyse(null), null), []);
const broken = analyse([null, {}, { id: "x" }, coin("grass", "grass", 1e9, null, null)]);
assert.ok(!JSON.stringify(buildInsights(broken, undefined)).includes("NaN"));
assert.ok(buildNote(a, "now").includes("Rotation leader: DePIN"));
assert.strictEqual(fmtPrice(0.0000123), "$0.0000123", "tiny price keeps precision");
assert.ok(!fmtPrice(1e-9).includes("NaN") && !fmtPrice(null).includes("NaN"));

console.log("insights.test.js: all assertions passed");
