"use strict";
/* Unit tests for Solana Narrative Radar pure functions. No dependencies.
   Run: node --test tests/app.test.js   (from the audit-copy folder) */
const test = require("node:test");
const assert = require("node:assert/strict");
const m = require("../app.js");

const coin = (id, mcap, c24, c7, extra = {}) => ({
  id, symbol: id.slice(0, 4), name: id, market_cap: mcap, total_volume: mcap / 10,
  current_price: 1,
  price_change_percentage_24h_in_currency: c24,
  price_change_percentage_7d_in_currency: c7, ...extra
});

test("weightedChange is market-cap weighted and ignores nulls/zero mcap", () => {
  const coins = [coin("a", 300, 10), coin("b", 100, -10), coin("c", 0, 999), coin("d", 500, null)];
  assert.equal(m.weightedChange(coins, "price_change_percentage_24h_in_currency"), 5);
  assert.equal(m.weightedChange([], "x"), null);
  assert.equal(m.weightedChange(null, "x"), null); // audit fix: was a throw
});

test("isExcluded: stables/wrapped/xStocks out, real coins in", () => {
  for (const id of ["tether", "usd-coin", "wrapped-bitcoin", "wrapped-solana",
                    "apple-xstock", "foo-tokenized-stock", "foo-usd-stable", "stable-foo-usd"])
    assert.equal(m.isExcluded({ id }), true, id);
  for (const id of ["solana", "raydium", "bonk", "jito-governance-token"])
    assert.equal(m.isExcluded({ id }), false, id);
  assert.equal(m.isExcluded(null), false);
});

test("sectorOf: SOL benchmark, mapped, unmapped, null-safe", () => {
  assert.equal(m.sectorOf({ id: "solana" }), "SOL (benchmark)");
  assert.equal(m.sectorOf({ id: "raydium" }), "DeFi");
  assert.equal(m.sectorOf({ id: "some-new-coin" }), "Other Solana");
  assert.equal(m.sectorOf(null), "Other Solana"); // audit fix: was a throw
});

test("analyse: rotation score = w24 + 0.35*w7, ranked, shares sum to 100", () => {
  const a = m.analyse([
    coin("solana", 1000, 1, 2),
    coin("raydium", 300, 10, 20),   // DeFi
    coin("orca", 100, -10, 0),      // DeFi -> w24 = 5, w7 = 15, score 10.25
    coin("bonk", 100, -5, -10),     // Memecoins score -8.5
    coin("tether", 99999, 0, 0)     // excluded despite huge mcap
  ]);
  const defi = a.sectors.find((s) => s.name === "DeFi");
  assert.equal(defi.w24, 5);
  assert.equal(defi.w7, 15);
  assert.ok(Math.abs(defi.score - 10.25) < 1e-9);
  assert.equal(a.sectors[0].name, "DeFi");
  assert.ok(Math.abs(a.sectors.reduce((s, x) => s + x.share, 0) - 100) < 1e-6);
  assert.equal(a.excludedCount, 1);
  assert.equal(a.universe.length, 4);
});

test("analyse: excluded vs dropped-for-no-mcap counted separately (audit fix)", () => {
  const a = m.analyse([coin("tether", 1e9, 0), coin("raydium", 0, 1),
                       coin("orca", null, 1), coin("bonk", 1e7, 1)]);
  assert.equal(a.excludedCount, 1);
  assert.equal(a.droppedCount, 2);
});

test("analyse: gainers/losers respect $5M floor and sign; breadth denominator", () => {
  const a = m.analyse([
    coin("solana", 1e10, 1, 1),
    coin("raydium", 1e8, 30, 1), coin("orca", 1e8, -20, 1),
    coin("bonk", 1e6, 500, 1),            // below floor: not a gainer
    coin("popcat", 1e8, null, 1)          // no 24h data: not in breadth denominator
  ]);
  assert.deepEqual(a.gainers.map((c) => c.id), ["raydium", "solana"].filter((id) => id !== "solana"));
  assert.deepEqual(a.losers.map((c) => c.id), ["orca"]);
  assert.deepEqual(a.breadthCount, [3, 4]); // solana, raydium, bonk green of 4 with data
});

test("analyse: empty/garbage input does not throw", () => {
  for (const input of [[], null, undefined, [null, {}, { id: "x" }]]) {
    const a = m.analyse(input);
    assert.equal(a.universe.length, 0);
    assert.equal(a.breadth, null);
  }
});

test("sectorSpark: zero aligned base yields finite index, not Infinity/NaN (audit fix)", () => {
  const long = Array.from({ length: 200 }, (_, i) => (i === 32 ? 0 : 100 + i));
  const short = Array.from({ length: 168 }, (_, i) => 50 + i);
  const spark = m.sectorSpark([
    coin("raydium", 1e8, 1, 1, { sparkline_in_7d: { price: long } }),
    coin("orca", 1e8, 1, 1, { sparkline_in_7d: { price: short } })
  ]);
  assert.ok(spark.every((v) => v === null || Number.isFinite(v)));
  assert.equal(m.sectorSpark([coin("raydium", 1e8, 1, 1)]), null); // no sparkline
});

test("esc neutralises HTML in API-supplied names/symbols (XSS)", () => {
  assert.equal(m.esc(`<img src=x onerror="alert(1)">`),
    "&lt;img src=x onerror=&quot;alert(1)&quot;&gt;");
  assert.equal(m.esc("a & b's"), "a &amp; b&#39;s");
  assert.equal(m.esc(null), "");
});

test("formatters handle null/NaN/small prices", () => {
  assert.equal(m.fmtPct(null), "—");
  assert.equal(m.fmtPct(NaN), "—");
  assert.equal(m.fmtPct(1.234), "+1.23%");
  assert.equal(m.fmtUsd(1.5e9), "$1.50B");
  assert.equal(m.fmtUsd(null), "—");
  assert.equal(m.fmtPrice(0.0000123), "$0.0000123");
  assert.equal(m.fmtScore(-2.5), "-2.50");
});

test("buildNote contains computed figures and disclaimer, survives missing SOL", () => {
  const a = m.analyse([coin("raydium", 1e8, 10, 20), coin("bonk", 1e8, -5, -5)]);
  const note = m.buildNote(a, "test-time");
  assert.match(note, /Rotation leader: DeFi/);
  assert.match(note, /Not financial advice/);
});

test("sparkSvg: short/garbage series render nothing, valid series render polyline", () => {
  assert.equal(m.sparkSvg(null, "#fff"), "");
  assert.equal(m.sparkSvg([1], "#fff"), "");
  assert.match(m.sparkSvg([1, 2, 3], "#fff"), /<polyline/);
});
