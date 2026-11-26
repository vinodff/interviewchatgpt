import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { createServer, request as httpRequest } from "node:http";
import { createHandler } from "../lib/handler.mjs";
import { fakeRest } from "./fake-rest.mjs";

const TOKEN = "t".repeat(43);
const audits = [];
let failAudit = false;
let server;
let port;
let cookie;

/** A raw request, so tests can set Host and Origin like an attacker could. */
function call(path, { method = "GET", headers = {}, body } = {}) {
  return new Promise((resolve, reject) => {
    const req = httpRequest({ host: "127.0.0.1", port, path, method, headers: { Host: `127.0.0.1:${port}`, ...headers } }, res => {
      let text = "";
      res.on("data", chunk => { text += chunk; });
      res.on("end", () => resolve({ status: res.statusCode, headers: res.headers, text }));
    });
    req.on("error", reject);
    if (body !== undefined) req.write(body);
    req.end();
  });
}

before(async () => {
  const rest = fakeRest({
    users: [{ id: "u1", email: "a@x.com", plan: "free", credit_seconds: 0 }],
    "users:update": (_, body) => [{ id: "u1", credit_seconds: body.credit_seconds }],
  });
  let handler;
  server = createServer((req, res) => handler(req, res));
  await new Promise(resolve => server.listen(0, "127.0.0.1", resolve));
  port = server.address().port;
  handler = createHandler({ rest, port, loginToken: TOKEN, audit: async entry => {
    if (failAudit) throw new Error("disk full");
    audits.push(entry);
  } });
  // Before signing in, everything is locked.
  const page = await call("/");
  assert.equal(page.status, 401);
  assert.match(page.text, /locked/);
  assert.equal((await call("/api/overview")).status, 401);
  assert.equal((await call("/?token=wrong")).status, 403);
  // The console link signs in once.
  const signIn = await call(`/?token=${TOKEN}`);
  assert.equal(signIn.status, 303);
  assert.match(signIn.headers["set-cookie"][0], /HttpOnly; SameSite=Strict/);
  cookie = signIn.headers["set-cookie"][0].split(";")[0];
});
after(() => server.close());

const postMinutes = (headers, body = JSON.stringify({ minutes: 15, note: "refund" })) =>
  call("/api/users/u1/minutes", { method: "POST", headers: { Cookie: cookie, "Content-Type": "application/json", ...headers }, body });

test("requests for another hostname are refused (DNS rebinding); localhost is fine", async () => {
  assert.equal((await call("/", { headers: { Host: `evil.example:${port}` } })).status, 421);
  assert.equal((await call("/", { headers: { Host: `localhost:${port}`, Cookie: cookie } })).status, 200);
});

test("the sign-in link works only once; a signed-in browser just goes back to the panel", async () => {
  const reused = await call(`/?token=${TOKEN}`);
  assert.equal(reused.status, 403);
  assert.match(reused.text, /already been used/);
  const again = await call(`/?token=${TOKEN}`, { headers: { Cookie: cookie } });
  assert.equal(again.status, 303);
  assert.equal(again.headers["set-cookie"], undefined);
});

test("signed in, the page and the API answer, with a strict content policy", async () => {
  const page = await call("/", { headers: { Cookie: cookie } });
  assert.equal(page.status, 200);
  assert.match(page.text, /InterviewWin Admin/);
  assert.match(page.headers["content-security-policy"], /default-src 'self'/);
  assert.equal(page.headers["referrer-policy"], "no-referrer");
  const detail = await call("/api/users/u1", { headers: { Cookie: cookie } });
  assert.equal(JSON.parse(detail.text).user.email, "a@x.com");
});

test("changes need the panel's own header, origin and JSON, and are written to the audit log", async () => {
  assert.equal((await postMinutes({})).status, 403);
  assert.equal((await postMinutes({ "X-IW-Admin": "1", Origin: "https://evil.example" })).status, 403);
  assert.equal((await postMinutes({ "X-IW-Admin": "1", "Content-Type": "text/plain" })).status, 415);
  const ok = await postMinutes({ "X-IW-Admin": "1", Origin: `http://127.0.0.1:${port}` });
  assert.equal(ok.status, 200);
  assert.deepEqual(JSON.parse(ok.text), { id: "u1", email: "a@x.com", minutesAdded: 15, minuteLimitBefore: 2, minuteLimitAfter: 17 });
  assert.deepEqual(audits.at(-1), { action: "add_minutes", userId: "u1", email: "a@x.com", minutes: 15, limitBefore: 2, limitAfter: 17, note: "refund" });
});

test("a grant that was applied is reported as done even if the audit log cannot be written", async () => {
  failAudit = true;
  try {
    const response = await postMinutes({ "X-IW-Admin": "1" });
    assert.equal(response.status, 200);
  } finally {
    failAudit = false;
  }
});

test("bad input gets a clear error, and oversized bodies are refused", async () => {
  const bad = await postMinutes({ "X-IW-Admin": "1" }, JSON.stringify({ minutes: -1 }));
  assert.equal(bad.status, 400);
  assert.match(JSON.parse(bad.text).error, /whole minutes/);
  assert.equal((await postMinutes({ "X-IW-Admin": "1" }, "x".repeat(5000))).status, 413);
  assert.equal((await call("/api/nope", { headers: { Cookie: cookie } })).status, 404);
});
