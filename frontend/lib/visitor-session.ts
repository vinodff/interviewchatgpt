/** The browser's localStorage, or null where it is refused (some private windows). */
export function readStorage(): Storage | null {
  try { return window.localStorage; } catch { return null; }
}

/** Whether this browser has a signed-in account: supabase-js keeps the session under sb-<project>-auth-token. */
export function hasSession(storage: Pick<Storage, "length" | "key"> | null) {
  if (!storage) return false;
  for (let index = 0; index < storage.length; index++) if (/^sb-.+-auth-token$/.test(storage.key(index) || "")) return true;
  return false;
}
