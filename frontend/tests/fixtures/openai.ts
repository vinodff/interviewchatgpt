/** OpenAI API response shapes for tests that stub fetch. */

export type Usage = { input_tokens: number; output_tokens: number; output_tokens_details?: { reasoning_tokens: number } };

const text = (value: unknown) => typeof value === "string" ? value : JSON.stringify(value);

/** A completed, non-streamed Responses API result whose output text is the value (JSON-encoded unless a string). */
export function openAIReply(value: unknown, usage?: Usage): Response {
  return Response.json({ status: "completed", output: [{ type: "message", role: "assistant", content: [{ type: "output_text", text: text(value) }] }], ...(usage ? { usage } : {}) });
}

/** A non-streamed result that stopped early, for example at the output token limit. */
export function openAIIncomplete(value: unknown, reason = "max_output_tokens"): Response {
  return Response.json({ status: "incomplete", incomplete_details: { reason }, output: [{ type: "message", role: "assistant", content: [{ type: "output_text", text: text(value) }] }] });
}

/** One server-sent event of the Responses API. */
export function sseEvent(payload: Record<string, unknown>): string {
  return `event: ${String(payload.type)}\ndata: ${JSON.stringify(payload)}\n\n`;
}

export const textDelta = (delta: string) => sseEvent({ type: "response.output_text.delta", delta });
export const completedEvent = (usage?: Usage) => sseEvent({ type: "response.completed", response: { status: "completed", ...(usage ? { usage } : {}) } });
export const incompleteEvent = (reason = "max_output_tokens") => sseEvent({ type: "response.incomplete", response: { status: "incomplete", incomplete_details: { reason } } });

/** A streamed Responses API result: the output text in one delta, then the end event. */
export function openAIStream(value: unknown, options: { usage?: Usage; incomplete?: string } = {}): Response {
  const end = options.incomplete ? incompleteEvent(options.incomplete) : completedEvent(options.usage);
  return new Response(sseEvent({ type: "response.created", response: { status: "in_progress" } }) + textDelta(text(value)) + end, { headers: { "Content-Type": "text/event-stream" } });
}

/** An audio transcription result. */
export const transcription = (value: string) => Response.json({ text: value });

/** An OpenAI error response. */
export const openAIError = (status: number, code = "server_error") => Response.json({ error: { message: "upstream detail", type: "error", code } }, { status });

/**
 * Realtime transcription events as the provider sends them over the speech socket. `interim` takes the
 * whole text heard so far for the open turn and sends only the new words, as the provider does.
 */
export function realtimeProvider(send: (event: Record<string, unknown>) => void) {
  let items = 0; let open: string | null = null; let shown = "";
  return {
    ready: () => send({ type: "session.created", session: { type: "transcription" } }),
    interim: (text: string) => {
      if (open === null) { open = `item_${++items}`; shown = ""; }
      const delta = text.startsWith(shown) ? text.slice(shown.length) : text; shown = text;
      send({ type: "conversation.item.input_audio_transcription.delta", item_id: open, content_index: 0, delta });
    },
    final: (text: string) => {
      const item = open ?? `item_${++items}`; open = null; shown = "";
      send({ type: "conversation.item.input_audio_transcription.completed", item_id: item, content_index: 0, transcript: text });
    },
  };
}
