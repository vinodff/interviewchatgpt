import { test } from "node:test";
import assert from "node:assert/strict";
import { authHeaders, createRest, queryString, RestError, totalFromRange } from "../lib/supabase.mjs";

function fakeFetch(reply) {
  const calls = [];
  const fetchImpl = async (url, init) => { calls.push({ url, init }); return reply(url, init); };
  return { calls, fetchImpl };
}
const response = (status, body, headers = {}) => new Response(body === undefined ? "" : JSON.stringify(body), { status, headers });

test("legacy JWT keys also go in Authorization; new secret keys do not", () => {
  assert.deepEqual(authHeaders("eyJabc"), { apikey: "eyJabc", Authorization: "Bearer eyJabc" });
  assert.deepEqual(authHeaders("sb_secret_x"), { apikey: "sb_secret_x" });
});

test("query strings keep repeated filters and drop empty values", () => {
  assert.equal(queryString([["a", "gte.1"], ["a", "lt.2"], ["b", ""], ["c", 0]]), "a=gte.1&a=lt.2&c=0");
  assert.equal(totalFromRange("0-49/1234"), 1234);
  assert.equal(totalFromRange("*/*"), null);
});

test("select sends the key, asks for an exact count and reads it back", async () => {
  const { calls, fetchImpl } = fakeFetch(() => response(200, [{ id: "u1" }], { "content-range": "0-0/7" }));
  const rest = createRest({ url: "https://x.supabase.co", key: "sb_secret_k", fetchImpl });
  const result = await rest.select("users", [["select", "id"]], { count: true });
  assert.deepEqual(result, { rows: [{ id: "u1" }], total: 7 });
  assert.equal(calls[0].url, "https://x.supabase.co/rest/v1/users?select=id");
  assert.equal(calls[0].init.headers.apikey, "sb_secret_k");
  assert.equal(calls[0].init.headers.Prefer, "count=exact");
  assert.equal(await rest.count("users", []), 7);
});

test("update patches with a JSON body and returns the changed rows", async () => {
  const { calls, fetchImpl } = fakeFetch(() => response(200, [{ id: "u1", credit_seconds: 600 }]));
  const rest = createRest({ url: "https://x.supabase.co", key: "eyJk", fetchImpl });
  const { rows } = await rest.update("users", [["id", "eq.u1"]], { credit_seconds: 600 });
  assert.deepEqual(rows, [{ id: "u1", credit_seconds: 600 }]);
  assert.equal(calls[0].init.method, "PATCH");
  assert.equal(calls[0].init.body, JSON.stringify({ credit_seconds: 600 }));
  assert.equal(calls[0].init.headers.Prefer, "return=representation");
});

test("errors explain themselves without ever including the key", async () => {
  const denied = createRest({ url: "https://x.supabase.co", key: "sb_secret_SECRET", fetchImpl: async () => response(401, { message: "Invalid API key" }) });
  await assert.rejects(denied.select("users", []), error => error instanceof RestError && error.status === 401 && /service_role/i.test(error.message) && !error.message.includes("SECRET"));
  const offline = createRest({ url: "https://x.supabase.co", key: "k", fetchImpl: async () => { throw new TypeError("fetch failed"); } });
  await assert.rejects(offline.select("users", []), /Could not reach Supabase/);
});
