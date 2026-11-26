/**
 * A small client for Supabase's REST API (PostgREST), using the service key, so the panel needs
 * no packages. Errors never include the key.
 */
const TIMEOUT_MS = 15_000;

export class RestError extends Error {
  constructor(message, status) { super(message); this.status = status; }
}

/** Legacy service_role keys are JWTs and also go in Authorization; new sb_secret_ keys must not. */
export function authHeaders(key) {
  return key.startsWith("eyJ") ? { apikey: key, Authorization: `Bearer ${key}` } : { apikey: key };
}

/** "0-49/1234" → 1234; "*" or a missing header → null. */
export function totalFromRange(header) {
  const match = /\/(\d+)$/.exec(header || "");
  return match ? Number(match[1]) : null;
}

/** Query string from [name, value] pairs, so a filter may repeat (e.g. two created_at bounds). */
export function queryString(params) {
  return params.filter(([, value]) => value !== undefined && value !== null && value !== "")
    .map(([name, value]) => `${encodeURIComponent(name)}=${encodeURIComponent(String(value))}`).join("&");
}

export function createRest({ url, key, fetchImpl = fetch }) {
  async function request(method, table, params, { body, count = false, single = false } = {}) {
    const headers = { ...authHeaders(key), Accept: "application/json" };
    const prefer = [];
    if (count) prefer.push("count=exact");
    if (method === "PATCH") prefer.push("return=representation");
    if (prefer.length) headers.Prefer = prefer.join(",");
    if (body !== undefined) headers["Content-Type"] = "application/json";
    let response;
    try {
      response = await fetchImpl(`${url}/rest/v1/${table}?${queryString(params)}`, {
        method, headers, body: body === undefined ? undefined : JSON.stringify(body), signal: AbortSignal.timeout(TIMEOUT_MS),
      });
    } catch (error) {
      throw new RestError(error?.name === "TimeoutError" ? "Supabase did not answer in time." : "Could not reach Supabase. Check your internet connection.", 502);
    }
    const text = await response.text();
    let data = null;
    try { data = text ? JSON.parse(text) : null; } catch { data = null; }
    if (!response.ok) {
      const reason = data && typeof data.message === "string" ? data.message : `HTTP ${response.status}`;
      const hint = response.status === 401 || response.status === 403 ? " Check SUPABASE_SERVICE_ROLE_KEY in admin/.env." : "";
      throw new RestError(`Supabase ${table}: ${reason}.${hint}`, response.status);
    }
    const rows = Array.isArray(data) ? data : data ? [data] : [];
    return { rows: single ? rows.slice(0, 1) : rows, total: count ? totalFromRange(response.headers.get("content-range")) : null };
  }
  return {
    select: (table, params, options) => request("GET", table, params, options),
    /** Count only: no rows are transferred. */
    count: async (table, params) => (await request("GET", table, [...params, ["select", "id"], ["limit", 1]], { count: true })).total ?? 0,
    update: (table, params, body) => request("PATCH", table, params, { body }),
  };
}
