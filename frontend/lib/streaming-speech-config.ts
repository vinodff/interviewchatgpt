/** Shared realtime transcription settings; credentials are minted only on the server. */
export const STREAMING_SPEECH_MODEL = "gpt-live-transcribe";
/** The browser connects here with a short-lived client secret; the session settings travel inside the secret. */
export const REALTIME_TRANSCRIPTION_URL = "wss://api.openai.com/v1/realtime?intent=transcription";
/** The realtime API accepts 16-bit mono PCM at 24 kHz only. */
export const REALTIME_AUDIO_RATE = 24000;
/** Client secrets start with this prefix; anything else from the ticket route is rejected. */
export const CLIENT_SECRET_PREFIX = "ek_";
/** Technical words both speech modes should spell the way interviews use them. */
export const SPEECH_KEYWORDS = ["Python", "JavaScript", "TypeScript", "React", "SQL", "DBMS", "OOP", "abstract class", "polymorphism", "dictionary", "linked list", "time complexity", "C++", "C#", "Kubernetes", "PostgreSQL"];

/**
 * Languages speech recognition listens for. Interviews in India often mix English with another language,
 * so the model is told to expect both. Answers have their own language setting.
 */
export const SPEECH_LANGUAGE_OPTIONS = [
  { value: "en", label: "English", codes: ["en"] },
  { value: "en-hi", label: "English + Hindi", codes: ["en", "hi"] },
  { value: "en-te", label: "English + Telugu", codes: ["en", "te"] },
  { value: "en-ta", label: "English + Tamil", codes: ["en", "ta"] },
  { value: "en-kn", label: "English + Kannada", codes: ["en", "kn"] },
  { value: "en-ml", label: "English + Malayalam", codes: ["en", "ml"] },
  { value: "en-mr", label: "English + Marathi", codes: ["en", "mr"] },
  { value: "en-bn", label: "English + Bengali", codes: ["en", "bn"] },
] as const;
export type SpeechLanguage = typeof SPEECH_LANGUAGE_OPTIONS[number]["value"];
const LANGUAGE_NAMES: Record<string, string> = { en: "English", hi: "Hindi", te: "Telugu", ta: "Tamil", kn: "Kannada", ml: "Malayalam", mr: "Marathi", bn: "Bengali" };

/** The language codes for a setup choice; anything unknown listens for English. */
export function speechLanguageCodes(value: unknown): string[] {
  return [...(SPEECH_LANGUAGE_OPTIONS.find(option => option.value === value) ?? SPEECH_LANGUAGE_OPTIONS[0]).codes];
}

/** Server check of what the browser asked for: one of the offered combinations, or null. */
export function validSpeechLanguages(value: unknown): string[] | null {
  if (!Array.isArray(value) || !value.every(code => typeof code === "string")) return null;
  const match = SPEECH_LANGUAGE_OPTIONS.find(option => option.codes.length === value.length && option.codes.every((code, index) => code === value[index]));
  return match ? [...match.codes] : null;
}

/**
 * The transcription session the client secret is locked to. The dedicated streaming model does no
 * turn detection of its own: the browser detects the end of each question and commits the audio.
 * With a second language, a short prompt tells the model to expect speech that switches between them.
 */
export const streamingSpeechSession = (model = STREAMING_SPEECH_MODEL, languages: readonly string[] = ["en"]) => ({
  type: "transcription",
  audio: { input: {
    format: { type: "audio/pcm", rate: REALTIME_AUDIO_RATE },
    transcription: {
      model, languages: [...languages], keywords: SPEECH_KEYWORDS,
      ...(languages.length > 1 ? { prompt: `A job interview. Speakers mix ${languages.map(code => LANGUAGE_NAMES[code] ?? code).join(" and ")}, sometimes in one sentence; keep technical terms in English.` } : {}),
    },
    turn_detection: null,
  } },
});

/** `languages`: what recognition listens for, which can be English only when the provider refused a mix. */
export type StreamingSpeechTicket = { token: string; expires_at: number; languages?: string[] };

export const STREAM_INTERRUPTED = "Streaming recognition was interrupted. Please restart and repeat the last question, or select Enhanced microphone.";
/** The provider refused our account (credits, billing or quota): nothing on the user's side helps, and every speech mode is affected. */
export const SPEECH_SERVICE_UNAVAILABLE = "Live speech recognition is unavailable right now because of a problem on our side, not your microphone or connection. Please try again later or contact support.";

/** What to tell the user when the provider ends the speech connection, from its close reason or error message. */
export function speechCloseMessage(reason: unknown): string {
  return typeof reason === "string" && /credit|billing|quota|exhausted|prepay|api key|api_key|unauthori[sz]ed/i.test(reason) ? SPEECH_SERVICE_UNAVAILABLE : STREAM_INTERRUPTED;
}
