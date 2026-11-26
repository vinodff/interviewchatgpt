import { test } from "node:test";
import assert from "node:assert/strict";
import { createSessionStore, isAllowedHost, isAllowedOrigin, newSecret, parseCookies, sameSecret, sessionCookie, SESSION_SECONDS } from "../lib/security.mjs";

test("only this computer's own hostnames are accepted (DNS rebinding is refused)", () => {
  assert.equal(isAllowedHost("127.0.0.1:4100", 4100), true);
  assert.equal(isAllowedHost("LOCALHOST:4100", 4100), true);
  assert.equal(isAllowedHost("evil.example:4100", 4100), false);
  assert.equal(isAllowedHost("127.0.0.1:4101", 4100), false);
  assert.equal(isAllowedHost(undefined, 4100), false);
});

test("an Origin, when sent, must be the panel itself", () => {
  assert.equal(isAllowedOrigin(undefined, 4100), true);
  assert.equal(isAllowedOrigin("http://127.0.0.1:4100", 4100), true);
  assert.equal(isAllowedOrigin("https://evil.example", 4100), false);
  assert.equal(isAllowedOrigin("null", 4100), false);
});

test("secrets are long, random and compared safely", () => {
  const secret = newSecret();
  assert.ok(secret.length >= 40);
  assert.notEqual(secret, newSecret());
  assert.equal(sameSecret(secret, secret), true);
  assert.equal(sameSecret(`${secret}x`, secret), false);
  assert.equal(sameSecret(undefined, secret), false);
});

test("the session cookie cannot be read by scripts or sent by other sites", () => {
  const cookie = sessionCookie("abc");
  assert.match(cookie, /HttpOnly/);
  assert.match(cookie, /SameSite=Strict/);
  assert.match(cookie, new RegExp(`Max-Age=${SESSION_SECONDS}`));
  assert.deepEqual(parseCookies("a=1; iw_admin=x%20y; broken"), { a: "1", iw_admin: "x y" });
});

test("sessions expire", () => {
  let now = 0;
  const store = createSessionStore(() => now);
  const id = store.create();
  assert.equal(store.isValid(id), true);
  assert.equal(store.isValid("guess"), false);
  now = SESSION_SECONDS * 1000 + 1;
  assert.equal(store.isValid(id), false);
});
