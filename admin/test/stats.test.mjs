import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { REPO_DIR } from "../lib/config.mjs";
import { allowanceFor, cleanSearch, isLiveNow, monthKey, PLAN_LIMITS, signupsByDay, sumAmounts, validGrant } from "../lib/stats.mjs";

test("plan limits match the website's, so the panel shows what users really get", () => {
  const source = readFileSync(join(REPO_DIR, "frontend", "lib", "supabase-server.ts"), "utf8");
  const literal = /PLAN_LIMITS[^=]*=\s*(\{[^}]*\})/.exec(source)?.[1];
  assert.ok(literal, "PLAN_LIMITS not found in frontend/lib/supabase-server.ts");
  assert.deepEqual(JSON.parse(literal.replace(/(\w+):/g, '"$1":')), PLAN_LIMITS);
});

test("allowance is free minutes plus the larger of plan and credit", () => {
  assert.equal(allowanceFor("free", 0), 2);
  assert.equal(allowanceFor("pro", 0), 62);
  assert.equal(allowanceFor("starter", 1200), 22);
  assert.equal(allowanceFor("free", 600), 12);
  assert.equal(allowanceFor("unknown", null), 2);
});

test("months and days are UTC, as the website bills them", () => {
  assert.equal(monthKey(new Date("2026-11-30T23:30:00-05:00")), "2026-12");
});

test("sign-ups per day cover every day, oldest first", () => {
  const now = new Date("2026-11-26T10:00:00Z");
  const days = signupsByDay(["2026-11-26T01:00:00Z", "2026-11-26T09:00:00Z", "2026-11-24T12:00:00Z", "2026-10-01T00:00:00Z", "bad"], now, 3);
  assert.deepEqual(days, [{ day: "2026-11-24", count: 1 }, { day: "2026-11-25", count: 0 }, { day: "2026-11-26", count: 2 }]);
});

test("revenue sums amounts; a session is live only with a recent heartbeat", () => {
  assert.equal(sumAmounts([{ amount: 99 }, { amount: "199.5" }, { amount: null }]), 298.5);
  const now = new Date("2026-11-26T10:00:00Z");
  assert.equal(isLiveNow({ status: "live", metrics: { last_billed_at: now.getTime() - 30_000 } }, now), true);
  assert.equal(isLiveNow({ status: "live", metrics: { last_billed_at: now.getTime() - 10 * 60_000 } }, now), false);
  assert.equal(isLiveNow({ status: "ended", metrics: { last_billed_at: now.getTime() } }, now), false);
});

test("search text cannot break out of the filter; grants are whole minutes within limits", () => {
  assert.equal(cleanSearch("  a,b)(*c@x.com  "), "a b c@x.com");
  assert.equal(cleanSearch("x".repeat(200)).length, 80);
  assert.equal(validGrant("15"), 15);
  for (const bad of [0, -5, 1.5, 1001, "abc", null]) assert.equal(validGrant(bad), null);
});
