import { test } from "node:test";
import assert from "node:assert/strict";
import { ConfigError, DEFAULT_PORT, parseEnvFile, resolveConfig } from "../lib/config.mjs";

const URL = "https://vcpvpzxytleafevindjb.supabase.co";

test("parseEnvFile reads KEY=value lines and ignores comments, blanks and quotes", () => {
  assert.deepEqual(parseEnvFile("# note\nA=1\n\nB = \"two words\"\r\nC='x=y'\nnot a line\n"), { A: "1", B: "two words", C: "x=y" });
});

test("resolveConfig prefers the environment, then admin/.env, then the site's public URL", () => {
  const config = resolveConfig({ env: { SUPABASE_SERVICE_ROLE_KEY: "eyJ.env" }, admin: { SUPABASE_SERVICE_ROLE_KEY: "eyJ.admin", ADMIN_PORT: "4200" }, site: { NEXT_PUBLIC_SUPABASE_URL: `${URL}/` } });
  assert.deepEqual(config, { supabaseUrl: URL, serviceKey: "eyJ.env", port: 4200 });
  assert.equal(resolveConfig({ admin: { SUPABASE_SECRET_KEY: "sb_secret_x", SUPABASE_URL: URL } }).port, DEFAULT_PORT);
});

test("resolveConfig explains a missing or public key, and rejects bad URLs and ports", () => {
  assert.throws(() => resolveConfig({ site: { NEXT_PUBLIC_SUPABASE_URL: URL } }), error => error instanceof ConfigError && /supabase\.com\/dashboard/.test(error.message));
  assert.throws(() => resolveConfig({ admin: { SUPABASE_URL: URL, SUPABASE_SERVICE_ROLE_KEY: "sb_publishable_abc" } }), /publishable/);
  assert.throws(() => resolveConfig({ admin: { SUPABASE_URL: "http://example.com", SUPABASE_SERVICE_ROLE_KEY: "k" } }), /https/);
  assert.throws(() => resolveConfig({ admin: { SUPABASE_URL: URL, SUPABASE_SERVICE_ROLE_KEY: "k", ADMIN_PORT: "80" } }), /ADMIN_PORT/);
});
