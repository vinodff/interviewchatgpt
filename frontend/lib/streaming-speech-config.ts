/** Shared wire setup; credentials are minted only on the server. */
export const STREAMING_SPEECH_MODEL = "models/gemini-3.5-transcribe-live";
export const streamingSpeechSetup = () => ({
  model: STREAMING_SPEECH_MODEL,
  generationConfig: { responseModalities: ["TEXT"] },
  inputAudioTranscription: {
    languageCodes: ["en-IN", "en-US"],
    mode: "VERBATIM",
    customVocabulary: ["Python", "JavaScript", "TypeScript", "React", "SQL", "DBMS", "OOP", "abstract class", "polymorphism", "dictionary", "linked list", "time complexity", "C++", "C#", "Kubernetes", "PostgreSQL"],
  },
  realtimeInputConfig: { automaticActivityDetection: {
    startOfSpeechSensitivity: "START_SENSITIVITY_HIGH",
    endOfSpeechSensitivity: "END_SENSITIVITY_HIGH",
    prefixPaddingMs: 300, silenceDurationMs: 500,
  } },
});

export type StreamingSpeechTicket = { token: string; expires_at: number };

export const STREAM_INTERRUPTED = "Streaming recognition was interrupted. Please restart and repeat the last question, or select Enhanced microphone.";
/** The provider refused our account (credits, billing or quota): nothing on the user's side helps, and every speech mode is affected. */
export const SPEECH_SERVICE_UNAVAILABLE = "Live speech recognition is unavailable right now because of a problem on our side, not your microphone or connection. Please try again later or contact support.";

/** What to tell the user when the provider closes the speech socket, from its close reason. */
export function speechCloseMessage(reason: unknown): string {
  return typeof reason === "string" && /credit|billing|quota|exhausted|prepay/i.test(reason) ? SPEECH_SERVICE_UNAVAILABLE : STREAM_INTERRUPTED;
}
