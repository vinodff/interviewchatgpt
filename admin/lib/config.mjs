import { existsSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

/**
 * Settings for the local admin panel. The Supabase secret key only ever lives in this process:
 * it is read from admin/.env (git-ignored) or the environment, and never sent to the browser.
 */
export const ADMIN_DIR = dirname(dirname(fileURLToPath(import.meta.url)));
export const REPO_DIR = dirname(ADMIN_DIR);
export const DEFAULT_PORT = 4100;
export const KEY_HELP = "https://supabase.com/dashboard/project/vcpvpzxytleafevindjb/settings/api-keys";

export class ConfigError extends Error {}

/** KEY=value lines; `#` comments, blank lines and surrounding quotes are ignored. */
export function parseEnvFile(text) {
  const values = {};
  for (const raw of String(text).split(/\r?\n/)) {
    const match = /^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=(.*)$/.exec(raw);
    if (!match) continue;
    let value = match[2].trim();
    if (value.length >= 2 && ((value.startsWith('"') && value.endsWith('"')) || (value.startsWith("'") && value.endsWith("'")))) value = value.slice(1, -1);
    values[match[1]] = value;
  }
  return values;
}

function readEnvFile(path) {
  return existsSync(path) ? parseEnvFile(readFileSync(path, "utf8")) : {};
}

/**
 * Process environment first, then admin/.env, then the website's frontend/.env.local (for the
 * public Supabase URL only; it holds no secret key).
 */
export function resolveConfig(sources) {
  const { env = {}, admin = {}, site = {} } = sources;
  const pick = name => env[name] || admin[name] || "";
  const supabaseUrl = (pick("SUPABASE_URL") || env.NEXT_PUBLIC_SUPABASE_URL || site.NEXT_PUBLIC_SUPABASE_URL || "").replace(/\/+$/, "");
  const serviceKey = pick("SUPABASE_SERVICE_ROLE_KEY") || pick("SUPABASE_SECRET_KEY");
  const port = Number(pick("ADMIN_PORT") || DEFAULT_PORT);

  if (!/^https:\/\/[a-z0-9-]+(\.[a-z0-9-]+)+$/i.test(supabaseUrl)) {
    throw new ConfigError("SUPABASE_URL is missing or not an https address. Set it in admin/.env.");
  }
  if (!serviceKey) {
    throw new ConfigError(`SUPABASE_SERVICE_ROLE_KEY is missing. Copy the service_role (or a Secret) key from ${KEY_HELP} into admin/.env.`);
  }
  if (/^sb_publishable_/.test(serviceKey)) {
    throw new ConfigError("That is the publishable (public) key. The admin panel needs the service_role or Secret key.");
  }
  if (!Number.isInteger(port) || port < 1024 || port > 65535) throw new ConfigError("ADMIN_PORT must be a number between 1024 and 65535.");
  return { supabaseUrl, serviceKey, port };
}

export function loadConfig(env = process.env) {
  return resolveConfig({
    env,
    admin: readEnvFile(join(ADMIN_DIR, ".env")),
    site: readEnvFile(join(REPO_DIR, "frontend", ".env.local")),
  });
}
