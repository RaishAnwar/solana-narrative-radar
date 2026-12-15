"use strict";
const assert = require("node:assert");
const { REFRESH, backoffDelayMs } = require("../app.js");

// Smart-refresh cadence: coins 30s, slow endpoints 120s, staggered 15s.
assert.strictEqual(REFRESH.coinsMs, 30000);
assert.strictEqual(REFRESH.slowMs, 120000);
assert.strictEqual(REFRESH.slowOffsetMs, 15000);
// Steady-state call rate: 2 coins + 0.5 categories + 0.5 trending = 3/min,
// same total as the old all-endpoints-every-60s scheme.
const callsPerMin = 60000 / REFRESH.coinsMs + 2 * (60000 / REFRESH.slowMs);
assert.strictEqual(callsPerMin, 3);
// Progressive 429 backoff: 60s -> 120s -> capped 120s.
assert.strictEqual(backoffDelayMs(1), 60000);
assert.strictEqual(backoffDelayMs(2), 120000);
assert.strictEqual(backoffDelayMs(5), 120000);
// Retry-After wins when longer, capped at 5 minutes.
assert.strictEqual(backoffDelayMs(1, 90), 90000);
assert.strictEqual(backoffDelayMs(1, 9999), 300000);
assert.strictEqual(backoffDelayMs(1, 0), 60000);
assert.strictEqual(backoffDelayMs(1, undefined), 60000);
console.log("refresh.test.js: all assertions passed");
