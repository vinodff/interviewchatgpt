import { readFile, appendFile, mkdir } from "node:fs/promises";
import { join, extname } from "node:path";
import { ADMIN_DIR, REPO_DIR } from "./config.mjs";
import { ACTION_HEADER, COOKIE_NAME, SECURITY_HEADERS, createSessionStore, isAllowedHost, isAllowedOrigin, parseCookies, sameSecret, sessionCookie } from "./security.mjs";
import { addMinutes, listPayments, listSessions, listUsers, overview, userDetail } from "./queries.mjs";

/** Every request to the admin panel: sign-in, the JSON API and the page's files. */
const PUBLIC_DIR = join(ADMIN_DIR, "public");
export const AUDIT_FILE = join(REPO_DIR, "data", "admin-audit.jsonl");
const STATIC = { "/": "index.html", "/admin.css": "admin.css", "/admin.js": "admin.js", "/dom.js": "dom.js", "/chart.js": "chart.js", "/favicon.svg": "favicon.svg" };
const TYPES = { ".html": "text/html; charset=utf-8", ".css": "text/css; charset=utf-8", ".js": "text/javascript; charset=utf-8", ".svg": "image/svg+xml" };
const MAX_BODY_BYTES = 4096;

export function send(response, status, body, headers = {}) {
  response.writeHead(status, { ...SECURITY_HEADERS, ...headers });
  response.end(body);
}
const sendJson = (response, status, value) => send(response, status, JSON.stringify(value), { "Content-Type": "application/json; charset=utf-8" });

const lockedPage = reason => `<!doctype html><meta charset="utf-8"><title>InterviewWin Admin</title><link rel="stylesheet" href="/admin.css">
<main class="locked"><h1>Admin panel is locked</h1><p>${reason}</p></main>`;
const LOCKED = lockedPage("Open the sign-in link shown in the admin panel's window. It starts with <code>http://127.0.0.1</code> and ends with <code>?token=…</code>.");
const LINK_USED = lockedPage("That sign-in link has already been used. Each link works once: close the admin panel's window and start it again for a new one.");

async function readBody(request) {
  let size = 0;
  const chunks = [];
  for await (const chunk of request) {
    size += chunk.length;
    if (size > MAX_BODY_BYTES) throw Object.assign(new Error("Request is too large."), { status: 413 });
    chunks.push(chunk);
  }
  try { return JSON.parse(Buffer.concat(chunks).toString("utf8") || "{}"); }
  catch { throw Object.assign(new Error("Request body must be JSON."), { status: 400 }); }
}

/** One JSON line per change, in data/ (git-ignored), so you can see what was changed and when. */
export async function appendAudit(entry, file = AUDIT_FILE) {
  await mkdir(join(file, ".."), { recursive: true });
  await appendFile(file, `${JSON.stringify({ at: new Date().toISOString(), ...entry })}\n`);
}

/**
 * The sign-in link works once: after it, the session cookie keeps you signed in, and a copy of the
 * link left in browser history or the console is worthless.
 */
export function createHandler({ rest, port, loginToken, sessions = createSessionStore(), audit = appendAudit }) {
  let linkUsed = false;
  const routes = [
    ["GET", /^\/api\/overview$/, () => overview(rest)],
    ["GET", /^\/api\/users$/, (_, url) => listUsers(rest, { q: url.searchParams.get("q") || "", page: url.searchParams.get("page") })],
    ["GET", /^\/api\/users\/([\w-]{1,64})$/, match => userDetail(rest, match[1])],
    ["GET", /^\/api\/sessions$/, (_, url) => listSessions(rest, { page: url.searchParams.get("page") })],
    ["GET", /^\/api\/payments$/, (_, url) => listPayments(rest, { page: url.searchParams.get("page"), status: url.searchParams.get("status") || "" })],
    ["POST", /^\/api\/users\/([\w-]{1,64})\/minutes$/, async (match, _, request) => {
      const body = await readBody(request);
      const result = await addMinutes(rest, match[1], body.minutes);
      // The minutes are already added: a failed log write must not report failure (and invite a second grant).
      try {
        await audit({ action: "add_minutes", userId: result.id, email: result.email, minutes: result.minutesAdded, limitBefore: result.minuteLimitBefore, limitAfter: result.minuteLimitAfter, note: String(body.note || "").slice(0, 200) });
      } catch (error) {
        console.error(`[admin] Minutes were added, but the audit log could not be written: ${error?.message}`);
      }
      return result;
    }],
  ];

  async function api(request, response, url, signedIn) {
    if (!signedIn) return sendJson(response, 401, { error: "Signed out. Restart the admin panel for a fresh sign-in link." });
    const route = routes.find(([method, pattern]) => method === request.method && pattern.test(url.pathname));
    if (!route) return sendJson(response, 404, { error: "Not found." });
    if (request.method !== "GET") {
      if (request.headers[ACTION_HEADER] !== "1" || !isAllowedOrigin(request.headers.origin, port)) {
        return sendJson(response, 403, { error: "Blocked: changes must come from the admin panel itself." });
      }
      if (!String(request.headers["content-type"] || "").startsWith("application/json")) return sendJson(response, 415, { error: "Changes must be sent as JSON." });
    }
    try {
      return sendJson(response, 200, await route[2](url.pathname.match(route[1]), url, request));
    } catch (error) {
      const status = Number(error?.status) >= 400 && Number(error.status) < 600 ? Number(error.status) : 500;
      if (status >= 500) console.error(`[admin] ${request.method} ${url.pathname}: ${error?.message}`);
      return sendJson(response, status, { error: error?.message || "Something went wrong." });
    }
  }

  return async function handle(request, response) {
    if (!isAllowedHost(request.headers.host, port)) return send(response, 421, "Wrong host.", { "Content-Type": "text/plain" });
    const url = new URL(request.url || "/", `http://127.0.0.1:${port}`);
    const signedIn = sessions.isValid(parseCookies(request.headers.cookie)[COOKIE_NAME]);

    if (request.method === "GET" && url.pathname === "/" && url.searchParams.has("token")) {
      if (signedIn) return send(response, 303, "", { Location: "/" });
      if (!sameSecret(url.searchParams.get("token"), loginToken)) return send(response, 403, LOCKED, { "Content-Type": TYPES[".html"] });
      if (linkUsed) return send(response, 403, LINK_USED, { "Content-Type": TYPES[".html"] });
      linkUsed = true;
      return send(response, 303, "", { Location: "/", "Set-Cookie": sessionCookie(sessions.create()) });
    }
    if (url.pathname.startsWith("/api/")) return api(request, response, url, signedIn);

    const file = STATIC[url.pathname];
    if (request.method !== "GET" || !file) return send(response, 404, "Not found.", { "Content-Type": "text/plain" });
    if (file === "index.html" && !signedIn) return send(response, 401, LOCKED, { "Content-Type": TYPES[".html"] });
    return send(response, 200, await readFile(join(PUBLIC_DIR, file)), { "Content-Type": TYPES[extname(file)] });
  };
}
