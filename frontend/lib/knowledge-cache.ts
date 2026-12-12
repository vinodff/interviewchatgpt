import { api, getApiAuthToken } from "./api";
import type { KnowledgeChunk } from "./knowledge-ranker";

/**
 * The session's sources (resume, notes), loaded once and kept in memory for a while. Setup screens start
 * the load early (prefetchKnowledge), so the first question of a session never waits for the network,
 * and the next session in the same window starts with them ready.
 */
const CHOSEN_SOURCES_MS = 10 * 60_000;
/** "All my sources" (the web app) can change with any upload, so it is reused only briefly. */
const ALL_SOURCES_MS = 60_000;

type Entry = { at: number; ttl: number; load: Promise<KnowledgeChunk[]> };
const cache = new Map<string, Entry>();

/** null means all of the user's sources; an empty list means none. */
function cacheKey(sources: readonly string[] | null): string {
  // The signed-in account is part of the key, so one account never sees another's sources.
  return `${getApiAuthToken() ?? "cookie"}|${sources === null ? "*" : [...sources].sort().join(",")}`;
}

export function loadKnowledgeChunks(sources: readonly string[] | null, now = Date.now()): Promise<KnowledgeChunk[]> {
  if (sources !== null && sources.length === 0) return Promise.resolve([]);
  const key = cacheKey(sources);
  const cached = cache.get(key);
  if (cached && now - cached.at < cached.ttl) return cached.load;
  const only = sources ? `?sources=${encodeURIComponent(sources.join(","))}` : "";
  const load = api<KnowledgeChunk[]>(`/knowledge/chunks${only}`).then(chunks =>
    Array.isArray(chunks) ? chunks.filter(chunk => sources === null || sources.includes(chunk.source_id)) : []);
  cache.set(key, { at: now, ttl: sources === null ? ALL_SOURCES_MS : CHOSEN_SOURCES_MS, load });
  // A failed load is not kept: the next session or prefetch tries again.
  load.catch(() => { if (cache.get(key)?.load === load) cache.delete(key); });
  return load;
}

/** Start loading a session's sources while the user is still on the setup screens. */
export function prefetchKnowledge(sources: readonly string[] | null): void {
  void loadKnowledgeChunks(sources).catch(() => undefined);
}

/** After an upload, a delete or a sign-out: the next session loads sources afresh. */
export function forgetKnowledge(): void {
  cache.clear();
}
