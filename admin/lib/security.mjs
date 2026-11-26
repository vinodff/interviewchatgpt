import { randomBytes, timingSafeEqual } from "node:crypto";

/**
 * The panel only answers on this computer. Three layers keep it private:
 * 1. The server listens on 127.0.0.1, so nothing on the network can reach it.
 * 2. The Host header must be 127.0.0.1 or localhost, which defeats DNS rebinding from a web page.
 * 3. A secret link printed at start-up signs you in; the session cookie is HttpOnly and
 *    SameSite=Strict, and changes need a custom header, so other sites cannot act for you.
 */
export const COOKIE_NAME = "iw_admin";
export const SESSION_SECONDS = 12 * 60 * 60;
export const ACTION_HEADER = "x-iw-admin";

export function newSecret() {
  return randomBytes(32).toString("base64url");
}

export function allowedHosts(port) {
  return [`127.0.0.1:${port}`, `localhost:${port}`];
}

export function isAllowedHost(host, port) {
  return typeof host === "string" && allowedHosts(port).includes(host.toLowerCase());
}

/** An Origin header, when a browser sends one, must be this panel itself. */
export function isAllowedOrigin(origin, port) {
  if (origin === undefined) return true;
  return allowedHosts(port).some(host => origin === `http://${host}`);
}

/** Constant-time comparison, so a wrong token cannot be guessed byte by byte from timing. */
export function sameSecret(given, expected) {
  if (typeof given !== "string" || typeof expected !== "string") return false;
  const a = Buffer.from(given);
  const b = Buffer.from(expected);
  return a.length === b.length && timingSafeEqual(a, b);
}

export function parseCookies(header) {
  const cookies = {};
  for (const part of String(header || "").split(";")) {
    const index = part.indexOf("=");
    if (index < 1) continue;
    const name = part.slice(0, index).trim();
    const value = part.slice(index + 1).trim();
    try { cookies[name] = decodeURIComponent(value); } catch { cookies[name] = value; }
  }
  return cookies;
}

export function sessionCookie(value, maxAge = SESSION_SECONDS) {
  return `${COOKIE_NAME}=${encodeURIComponent(value)}; HttpOnly; SameSite=Strict; Path=/; Max-Age=${maxAge}`;
}

/** Sessions live in memory: restarting the panel signs everyone out. */
export function createSessionStore(now = () => Date.now()) {
  const sessions = new Map();
  return {
    create() {
      const id = newSecret();
      sessions.set(id, now() + SESSION_SECONDS * 1000);
      return id;
    },
    isValid(id) {
      if (typeof id !== "string") return false;
      const expires = sessions.get(id);
      if (!expires) return false;
      if (expires < now()) { sessions.delete(id); return false; }
      return true;
    },
  };
}

export const SECURITY_HEADERS = {
  "Content-Security-Policy": "default-src 'self'; img-src 'self' data:; style-src 'self'; script-src 'self'; connect-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'",
  "X-Content-Type-Options": "nosniff",
  "X-Frame-Options": "DENY",
  "Referrer-Policy": "no-referrer",
  "Cache-Control": "no-store",
};
