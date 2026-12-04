/** Server-only access to the OpenAI API. The key never leaves the server. */

export const OPENAI_API = "https://api.openai.com/v1";
/** Error bodies are read only to tell an exhausted quota from a rate limit; they are never shown or logged. */
const ERROR_BODY_LIMIT = 4096;

/** The server's OpenAI key, or null when AI is not configured. */
export function openAIKey(): string | null {
  return process.env.OPENAI_API_KEY?.trim() || null;
}

export function openAIHeaders(key: string, json = true): Record<string, string> {
  return { Authorization: `Bearer ${key}`, ...(json ? { "Content-Type": "application/json" } : {}) };
}

/**
 * The status to record for a failed response, with its body consumed.
 * OpenAI reports an exhausted quota or billing problem as 429 insufficient_quota, the same status as a
 * rate limit; it is returned as 402 so the caller stops instead of trying every model.
 */
export async function failureStatus(response: Response): Promise<number> {
  if (response.status !== 429) { await response.body?.cancel().catch(() => undefined); return response.status; }
  try {
    const text = (await response.text()).slice(0, ERROR_BODY_LIMIT);
    return /"(?:insufficient_quota|billing_hard_limit_reached|billing_not_active)"/.test(text) ? 402 : 429;
  } catch { return 429; }
}

export type ResponseStatus = "completed" | "incomplete" | "failed";
export type ResponseResult = { text: string; status: ResponseStatus; incompleteReason?: string };

/** Text, status and stop reason of a non-streamed Responses API result. */
export function responseResult(payload: unknown): ResponseResult {
  const body = payload && typeof payload === "object" ? payload as Record<string, unknown> : {};
  const output = Array.isArray(body.output) ? body.output : [];
  const text = output
    .filter((item): item is { type: string; content?: unknown } => !!item && typeof item === "object" && (item as { type?: unknown }).type === "message")
    .flatMap(item => Array.isArray(item.content) ? item.content : [])
    .filter((part): part is { type: string; text: string } => !!part && typeof part === "object" && part.type === "output_text" && typeof part.text === "string")
    .map(part => part.text).join("");
  const status: ResponseStatus = body.status === "completed" ? "completed" : body.status === "incomplete" ? "incomplete" : "failed";
  const details = body.incomplete_details && typeof body.incomplete_details === "object" ? body.incomplete_details as Record<string, unknown> : null;
  return { text, status, ...(typeof details?.reason === "string" ? { incompleteReason: details.reason } : {}) };
}

/** A strict JSON schema response format: every property required, no extra properties. */
export function jsonSchemaFormat(name: string, properties: Record<string, unknown>): { format: Record<string, unknown> } {
  return { format: { type: "json_schema", name, strict: true, schema: { type: "object", properties, required: Object.keys(properties), additionalProperties: false } } };
}
