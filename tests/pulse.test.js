"use strict";
const assert = require("node:assert");
const { parsePools, poolTakeaway, fmtAge, dexLabel, PULSE_MS } = require("../app.js");

assert.strictEqual(PULSE_MS, 120000); // slow cadence, no extra CoinGecko main-API load

const payload = { data: [
  { attributes: { name: "TWO / SOL", reserve_in_usd: "203120.28",
      volume_usd: { h24: "2524771.5" }, price_change_percentage: { h24: "59.892" },
      transactions: { h24: { buys: 17222, sells: 15493 } },
      pool_created_at: "2026-12-09T12:10:13Z" },
    relationships: { dex: { data: { id: "pumpswap" } } } },
  { attributes: { name: "<script>alert(1)</script> / SOL", reserve_in_usd: null,
      volume_usd: {}, price_change_percentage: {}, transactions: {},
      pool_created_at: "not-a-date" },
    relationships: { dex: { data: { id: "raydium-clmm" } } } },
  { attributes: { name: "   " } },               // blank name dropped
  { attributes: null },                          // malformed dropped
  null, "garbage",                               // malformed dropped
  { attributes: { name: "OLD / USDC", reserve_in_usd: "9000000",
      volume_usd: { h24: "100000" }, price_change_percentage: { h24: "-3.5" },
      transactions: { h24: { buys: 10, sells: 90 } },
      pool_created_at: "2023-01-01T00:00:00Z" },
    relationships: { dex: { data: { id: "some-new-dex" } } } }
]};
const pools = parsePools(payload);
assert.strictEqual(pools.length, 3);
assert.strictEqual(pools[0].name, "TWO / SOL");
assert.strictEqual(pools[0].dex, "PumpSwap");
assert.ok(Math.abs(pools[0].liquidity - 203120.28) < 0.01);
assert.strictEqual(pools[0].buys24h, 17222);
assert.ok(Math.abs(pools[0].change24h - 59.892) < 0.001);
// Missing fields become null (rendered as —), never invented numbers.
assert.strictEqual(pools[1].liquidity, null);
assert.strictEqual(pools[1].volume24h, null);
assert.strictEqual(pools[1].buys24h, null);
assert.strictEqual(pools[1].dex, "Raydium CLMM");
assert.strictEqual(pools[2].dex, "Some New Dex");
// Limit respected; garbage payloads yield [] (section hides).
assert.strictEqual(parsePools(payload, 1).length, 1);
for (const bad of [null, undefined, {}, { data: "x" }, { data: [] }, 42])
  assert.deepStrictEqual(parsePools(bad), []);

assert.strictEqual(dexLabel(""), "DEX");
assert.strictEqual(dexLabel(null), "DEX");
assert.strictEqual(dexLabel("orca-whirlpools"), "Orca");

const now = Date.parse("2026-12-15T12:00:00Z");
assert.strictEqual(fmtAge("2026-12-15T11:30:00Z", now), "30m old");
assert.strictEqual(fmtAge("2026-12-14T12:00:00Z", now), "24h old");
assert.strictEqual(fmtAge("2026-12-09T12:00:00Z", now), "6d old");
assert.strictEqual(fmtAge("2023-12-15T12:00:00Z", now), "3.0y old");
assert.strictEqual(fmtAge("junk", now), "—");
assert.strictEqual(fmtAge(null, now), "—");

const take = poolTakeaway(pools, now);
assert.ok(take.includes("balanced"), take);                    // 17232 buys vs 15583 sells = 53%
assert.ok(take.includes("TWO / SOL on PumpSwap"), take);        // deepest volume
assert.ok(take.includes("$2.5M traded"), take);
assert.ok(!take.includes("NaN"), take);
const sellTake = poolTakeaway([{ name: "A / SOL", dex: "Orca", volume24h: 5, buys24h: 10, sells24h: 90, createdAt: null }], now);
assert.ok(sellTake.includes("Sellers are pressing"), sellTake);
assert.ok(sellTake.includes("10%"), sellTake);
const flatTake = poolTakeaway([{ name: "B / SOL", dex: "Orca", volume24h: null, buys24h: 50, sells24h: 50, createdAt: null }], now);
assert.ok(flatTake.includes("balanced"), flatTake);
assert.strictEqual(poolTakeaway([], now), "");
assert.strictEqual(poolTakeaway(null, now), "");
assert.strictEqual(poolTakeaway([{ name: "C", dex: "DEX", volume24h: null, buys24h: null, sells24h: null, createdAt: null }], now), "");

console.log("pulse.test.js: all assertions passed");
