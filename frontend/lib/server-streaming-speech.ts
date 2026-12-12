import { CLIENT_SECRET_PREFIX, STREAMING_SPEECH_MODEL, streamingSpeechSession, type StreamingSpeechTicket } from "./streaming-speech-config";
import { failureStatus, OPENAI_API, openAIHeaders, openAIKey } from "./openai";

/** Two secret tries fit inside the browser's 8 s speech handshake; a secret normally takes under a second. */
const MINT_TIMEOUT_MS = 3500;
const MINT_ATTEMPTS = 2;
/** The secret only has to open the connection; the browser asks for a new one for each reconnect. */
const SECRET_LIFETIME_S = 600;
const MAX_SECRET_LENGTH = 8192;

/** "refused": the provider refuses this account (bad key, exhausted quota or billing), so no speech mode can work. */
export type SpeechTicketResult = StreamingSpeechTicket | "refused" | null;

/**
 * A busy provider sometimes drops one request; one quick retry keeps the session from failing to start.
 * When a second language is refused (an unsupported code or prompt), the session still starts in English
 * and the ticket says so.
 */
export async function createSpeechTicket(signal: AbortSignal, languages: readonly string[] = ["en"]): Promise<SpeechTicketResult> {
  const key = openAIKey();
  if (!key) return null;
  if (languages.length <= 1) return mintWithRetry(key, signal, ["en"]);
  const mixed = await mintWithRetry(key, signal, languages);
  if (mixed === "refused" || signal.aborted) return mixed;
  if (mixed) return { ...mixed, languages: [...languages] };
  const english = await mintWithRetry(key, signal, ["en"]);
  return english && english !== "refused" ? { ...english, languages: ["en"] } : english;
}

async function mintWithRetry(key: string, signal: AbortSignal, languages: readonly string[]): Promise<SpeechTicketResult> {
  for (let attempt = 1; attempt <= MINT_ATTEMPTS; attempt++) {
    const result = await mintOnce(key, signal, languages);
    if (result !== "retry") return result;
    if (signal.aborted) return null;
  }
  return null;
}

/** "retry": the provider was busy or unreachable; null: it refused the request for good. */
async function mintOnce(key: string, signal: AbortSignal, languages: readonly string[]): Promise<SpeechTicketResult | "retry"> {
  try {
    const response = await fetch(`${OPENAI_API}/realtime/client_secrets`, {
      method: "POST", headers: openAIHeaders(key),
      signal: AbortSignal.any([signal, AbortSignal.timeout(MINT_TIMEOUT_MS)]), cache: "no-store",
      body: JSON.stringify({
        expires_after: { anchor: "created_at", seconds: SECRET_LIFETIME_S },
        session: streamingSpeechSession(process.env.OPENAI_REALTIME_TRANSCRIPTION_MODEL?.trim() || STREAMING_SPEECH_MODEL, languages),
      }),
    });
    if (!response.ok) {
      const status = await failureStatus(response);
      if (status === 401 || status === 402 || status === 403) return "refused";
      return status === 429 || status >= 500 ? "retry" : null;
    }
    const body: unknown = await response.json();
    if (!body || typeof body !== "object") return null;
    const { value, expires_at: expiresAt } = body as Record<string, unknown>;
    if (typeof value !== "string" || !value.startsWith(CLIENT_SECRET_PREFIX) || value.length > MAX_SECRET_LENGTH) return null;
    if (typeof expiresAt !== "number" || !Number.isFinite(expiresAt) || expiresAt * 1000 <= Date.now()) return null;
    return { token: value, expires_at: expiresAt * 1000 };
  } catch { return signal.aborted ? null : "retry"; }
}
