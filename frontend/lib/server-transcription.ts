import { modelAttempts, modelChain, recordModelResult, transcriptionModels } from "./ai-models";
import { failureStatus, OPENAI_API, openAIHeaders, openAIKey } from "./openai";
import { SPEECH_KEYWORDS } from "./streaming-speech-config";

/** All models together must finish before the browser abandons the segment (15s). */
const TRANSCRIPTION_BUDGET_MS = 13_000;
const TRANSCRIPTION_ATTEMPT_MS = 6_000;
const TRANSCRIPTION_PROMPT = `A technical job interview in English. Vocabulary: ${SPEECH_KEYWORDS.join(", ")}.`;

/** Accept only the bounded PCM WAV format emitted by Enhanced microphone mode. */
export function validMicrophoneWav(value: unknown): string | null {
  if (typeof value !== "string" || value.length > 256064 || value.length % 4 || !/^[A-Za-z0-9+/]+={0,2}$/.test(value)) return null;
  const wav = Buffer.from(value, "base64");
  if (wav.length < 3244 || wav.length > 192044 || wav.toString("base64") !== value) return null;
  if (wav.toString("ascii", 0, 4) !== "RIFF" || wav.toString("ascii", 8, 12) !== "WAVE" || wav.toString("ascii", 12, 16) !== "fmt " || wav.toString("ascii", 36, 40) !== "data") return null;
  if (wav.readUInt32LE(4) !== wav.length - 8 || wav.readUInt32LE(16) !== 16 || wav.readUInt16LE(20) !== 1 || wav.readUInt16LE(22) !== 1 || wav.readUInt32LE(24) !== 16000 || wav.readUInt32LE(28) !== 32000 || wav.readUInt16LE(32) !== 2 || wav.readUInt16LE(34) !== 16 || wav.readUInt32LE(40) !== wav.length - 44 || (wav.length - 44) % 2) return null;
  return value;
}

/** Transcribes one Enhanced microphone clip. Null means no model could; "" means no intelligible speech. */
export async function transcribeMicrophone(audio: string, signal: AbortSignal, budgetMs = TRANSCRIPTION_BUDGET_MS): Promise<string | null> {
  const key = openAIKey();
  if (!key) return null;
  const wav = new Blob([Buffer.from(audio, "base64")], { type: "audio/wav" });
  const deadline = Date.now() + budgetMs;
  for (const { model, timeoutMs: attemptMs } of modelAttempts(modelChain(transcriptionModels()), TRANSCRIPTION_ATTEMPT_MS, deadline)) {
    if (signal.aborted) return null;
    const timeout = new AbortController(); const timer = setTimeout(() => timeout.abort(), attemptMs);
    try {
      const form = new FormData();
      form.append("model", model); form.append("file", wav, "clip.wav"); form.append("language", "en");
      form.append("response_format", "json"); form.append("prompt", TRANSCRIPTION_PROMPT);
      const response = await fetch(`${OPENAI_API}/audio/transcriptions`, {
        method: "POST", headers: openAIHeaders(key, false), body: form, signal: AbortSignal.any([signal, timeout.signal]), cache: "no-store",
      });
      if (!response.ok) {
        if (recordModelResult("transcription", model, await failureStatus(response)) === "stop") return null;
        continue;
      }
      recordModelResult("transcription", model, response.status);
      const result: unknown = await response.json();
      if (result && typeof result === "object" && "text" in result && typeof result.text === "string" && result.text.length <= 3000) return result.text.trim();
    } catch {
      // Try the next model within the request's bounded lifetime; never fabricate a transcript.
      if (timeout.signal.aborted && attemptMs === TRANSCRIPTION_ATTEMPT_MS && !signal.aborted) recordModelResult("transcription", model, "timeout");
    }
    finally { clearTimeout(timer); }
  }
  return null;
}
