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
 * The transcription session the client secret is locked to. The dedicated streaming model does no
 * turn detection of its own: the browser detects the end of each question and commits the audio.
 */
export const streamingSpeechSession = (model = STREAMING_SPEECH_MODEL) => ({
  type: "transcription",
  audio: { input: {
    format: { type: "audio/pcm", rate: REALTIME_AUDIO_RATE },
    transcription: { model, languages: ["en"], keywords: SPEECH_KEYWORDS },
    turn_detection: null,
  } },
});

export type StreamingSpeechTicket = { token: string; expires_at: number };

export const STREAM_INTERRUPTED = "Streaming recognition was interrupted. Please restart and repeat the last question, or select Enhanced microphone.";
/** The provider refused our account (credits, billing or quota): nothing on the user's side helps, and every speech mode is affected. */
export const SPEECH_SERVICE_UNAVAILABLE = "Live speech recognition is unavailable right now because of a problem on our side, not your microphone or connection. Please try again later or contact support.";

/** What to tell the user when the provider ends the speech connection, from its close reason or error message. */
export function speechCloseMessage(reason: unknown): string {
  return typeof reason === "string" && /credit|billing|quota|exhausted|prepay|api key|api_key|unauthori[sz]ed/i.test(reason) ? SPEECH_SERVICE_UNAVAILABLE : STREAM_INTERRUPTED;
}
