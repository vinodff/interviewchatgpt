import { streamingSpeechSetup, type StreamingSpeechTicket } from "./streaming-speech-config";

const PROVIDER = "https://generativelanguage.googleapis.com/v1beta";
/** Any cheap billed model works: auth_tokens and countTokens still succeed for an account that cannot pay. */
const ACCOUNT_CHECK_MODEL = "gemini-3.5-flash-lite";
const PROVIDER_TIMEOUT_MS = 6000;
/** Two token tries fit inside the browser's 8 s speech handshake; a token normally takes under a second. */
const MINT_TIMEOUT_MS = 3500;
const MINT_ATTEMPTS = 2;

/** "refused": the provider refuses this account (e.g. depleted prepaid credits), so no speech mode can work. */
export type SpeechTicketResult = StreamingSpeechTicket | "refused" | null;

export async function createSpeechTicket(signal: AbortSignal): Promise<SpeechTicketResult> {
  const key = process.env.GEMINI_API_KEY;
  if (!key) return null;
  const settled = new AbortController();
  const scoped = AbortSignal.any([signal, settled.signal]);
  const minted = mintTicket(key, scoped);
  // A refused account still gets a token and is only turned away on the socket, after the
  // client's startup budget, so the user would see a misleading timeout. A one-token request
  // reports the refusal in about a second; it never delays a ticket that arrives first.
  const refused = accountRefused(key, scoped).then((isRefused): Promise<SpeechTicketResult> | "refused" => isRefused ? "refused" : minted);
  try { return await Promise.race([minted, refused]); }
  finally { settled.abort(); }
}

/** A busy provider sometimes drops one token request; one quick retry keeps the session from failing to start. */
async function mintTicket(key: string, signal: AbortSignal): Promise<StreamingSpeechTicket | null> {
  for (let attempt = 1; attempt <= MINT_ATTEMPTS; attempt++) {
    const result = await mintOnce(key, signal);
    if (result !== "retry") return result;
    if (signal.aborted) return null;
  }
  return null;
}

/** "retry": the provider was busy or unreachable; null: it refused the request for good. */
async function mintOnce(key: string, signal: AbortSignal): Promise<StreamingSpeechTicket | null | "retry"> {
  const expires = Date.now() + 30 * 60000;
  try {
    const response = await fetch(`${PROVIDER}/auth_tokens`, {
      method: "POST", headers: { "Content-Type": "application/json", "x-goog-api-key": key },
      signal: AbortSignal.any([signal, AbortSignal.timeout(MINT_TIMEOUT_MS)]), cache: "no-store",
      // This is the REST wire name used by Google's SDK. With no fieldMask,
      // ALL setup fields (including absent tools/instructions) are locked.
      body: JSON.stringify({ uses: 1, expireTime: new Date(expires).toISOString(),
        newSessionExpireTime: new Date(Date.now() + 60000).toISOString(),
        bidiGenerateContentSetup: streamingSpeechSetup() }),
    });
    if (!response.ok) { await response.body?.cancel().catch(() => undefined); return response.status === 429 || response.status >= 500 ? "retry" : null; }
    const body: unknown = await response.json();
    if (!body || typeof body !== "object" || !("name" in body) || typeof body.name !== "string" || !body.name.startsWith("auth_tokens/") || body.name.length > 8192) return null;
    return { token: body.name, expires_at: expires };
  } catch { return signal.aborted ? null : "retry"; }
}

/** True only for HTTP 402 (billing). Any other failure is not proof of a refused account. */
async function accountRefused(key: string, signal: AbortSignal): Promise<boolean> {
  try {
    const response = await fetch(`${PROVIDER}/models/${ACCOUNT_CHECK_MODEL}:generateContent`, {
      method: "POST", headers: { "Content-Type": "application/json", "x-goog-api-key": key },
      signal: AbortSignal.any([signal, AbortSignal.timeout(PROVIDER_TIMEOUT_MS)]), cache: "no-store",
      body: JSON.stringify({ contents: [{ parts: [{ text: "ok" }] }], generationConfig: { maxOutputTokens: 1 } }),
    });
    await response.body?.cancel().catch(() => undefined);
    return response.status === 402;
  } catch { return false; }
}
