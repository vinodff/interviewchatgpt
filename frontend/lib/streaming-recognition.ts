import { api, ApiError, post } from "./api";
import { AudioCapture } from "./capture";
import { packetSamples, signalLevel } from "./quiet-audio";
import { CLIENT_SECRET_PREFIX, REALTIME_TRANSCRIPTION_URL, SPEECH_SERVICE_UNAVAILABLE, speechCloseMessage, type StreamingSpeechTicket } from "./streaming-speech-config";
import type { MicrophoneLevel } from "./enhanced-recognition";
import type { CaptureFactory, PacketCapture } from "./desktop-audio";

type SpeechResult = { 0: { transcript: string }; isFinal: boolean; length: number };
type SpeechEvent = { resultIndex: number; results: SpeechResult[]; audio_start_ms: number; audio_end_ms: number };
type Frame = { data: string; end: boolean; at: number; voiced: boolean };
type RealtimeEvent = { type?: unknown; item_id?: unknown; delta?: unknown; transcript?: unknown; error?: { code?: unknown; message?: unknown } };

/** Below this level a 100 ms frame is silence, even in a perfectly quiet room. */
const SPEECH_RMS = 0.00012;
/**
 * In a room with background noise, speech must be this many times louder than its quietest recent frames.
 * Kept low on purpose: missing a pause only falls back to the provider's slower end detection, while
 * calling quiet speech a pause would split a question.
 */
const NOISE_MARGIN = 2;
/** About ten seconds of frames: one spoken question cannot fill all of it with speech. */
const NOISE_WINDOW_FRAMES = 100;
/** The quietest frame says little about the room until about a second of audio has been heard. */
const MIN_NOISE_FRAMES = 10;
/** Silent frames in a row that end a turn locally; the audio is then committed and the provider finalizes it. */
const END_SILENCE_FRAMES = 4;
/** Ten seconds of audio with no speech, locally or from the provider, is dropped instead of committed. */
const IDLE_CLEAR_FRAMES = 100;
/** Speech the provider heard but the local detector did not (very quiet) is committed after this much quiet. */
const PROVIDER_ONLY_COMMIT_MS = 1500;
/** Renew at a quiet boundary well before the provider's 60-minute session limit. */
const RENEW_AFTER_MS = 20 * 60000;
const SESSION_LIMIT_MS = 55 * 60000;
/** Audio that may wait for the socket: six seconds of 100 ms frames. */
const MAX_QUEUED_FRAMES = 60;
/** Startup audio kept when the first connection is slow; older frames would count as a stalled connection. */
const STARTUP_BACKLOG_MS = 5000;

/** 16 kHz microphone samples to the provider's 24 kHz, linearly interpolated, with gain and clipping applied. */
export function toProviderPcm(samples: Int16Array, gain: number): Uint8Array {
  const length = Math.floor(samples.length * 3 / 2);
  const bytes = new Uint8Array(length * 2); const view = new DataView(bytes.buffer);
  for (let index = 0; index < length; index++) {
    const position = index * 2 / 3; const left = Math.floor(position);
    const right = Math.min(left + 1, samples.length - 1);
    const value = samples[left] + (samples[right] - samples[left]) * (position - left);
    view.setInt16(index * 2, Math.max(-32768, Math.min(32767, Math.round(value * gain))), true);
  }
  return bytes;
}

/**
 * Speech threshold for this room. A fixed threshold alone never sees a pause once fan or street noise
 * is above it, so the end of a question was only detected by the provider, up to seconds later.
 */
export function speechThreshold(recentLevels: readonly number[]): number {
  if (recentLevels.length < MIN_NOISE_FRAMES) return SPEECH_RMS;
  return Math.max(SPEECH_RMS, Math.min(...recentLevels) * NOISE_MARGIN);
}

/** Persistent, text-only speech recognition. No long-lived provider key enters the browser. */
export class StreamingRecognition {
  continuous = true; interimResults = true; lang = "en-US";
  /** Languages to listen for, e.g. ["en", "hi"] for English mixed with Hindi. */
  languages: string[] = ["en"];
  private languageNoticeShown = false;
  onspeechstart?: () => void;
  get speakingNow() { return this.audible; }
  onresult: ((event: SpeechEvent) => void) | null = null;
  onerror: ((event: { error?: string; detail?: string }) => void) | null = null;
  onend: (() => void) | null = null;
  ready: Promise<void> = Promise.resolve();
  private capture: PacketCapture | null = null;
  private socket: WebSocket | null = null;
  private request: AbortController | null = null;
  private queue: Frame[] = [];
  private stopped = false;
  private connected = false;
  private connecting = false;
  private gain = 1;
  private frames = 0;
  private silence = 0;
  private audible = false;
  private recentLevels: number[] = [];
  private everConnected = false;
  private lastAudibleAt = 0;
  private turnStartedAt = 0;
  private connectedAt = 0;
  /** Audio sent since the last commit or clear, and whether any of it was speech locally or for the provider. */
  private bufferFrames = 0;
  private bufferVoiced = false;
  private bufferItem: string | null = null;
  private lastDeltaAt = 0;
  /** Transcript text per provider item that has not been finalized yet. */
  private interim = new Map<string, string>();
  private committedItems = new Set<string>();
  /** Commits sent whose final transcript has not arrived. */
  private unfinishedCommits = 0;
  private handshake: ReturnType<typeof setTimeout> | null = null;
  private rotation: ReturnType<typeof setInterval> | null = null;
  private deadline: ReturnType<typeof setTimeout> | null = null;
  private pumpTimer: ReturnType<typeof setTimeout> | null = null;
  private resolveReady: (() => void) | null = null;
  private rejectReady: ((reason: Error) => void) | null = null;

  /** createCapture lets the desktop app supply mixed system + microphone audio; the default is the microphone. */
  constructor(private onLevel: (level: MicrophoneLevel) => void, private onStatus: (detail: string) => void, private createCapture?: CaptureFactory) {}

  start(): void {
    if (this.stopped || this.capture) return;
    this.ready = new Promise<void>((resolve, reject) => { this.resolveReady = resolve; this.rejectReady = reject; });
    void this.ready.catch(() => undefined);
    try {
      // Construct synchronously in Start's gesture so Android/iOS can grant capture.
      const onPacket = (packet: ArrayBuffer) => this.packet(packet);
      const onEnded = (message?: string) => this.fail(message || "Microphone capture was interrupted. Restart the session.");
      this.capture = this.createCapture ? this.createCapture(onPacket, onEnded) : new AudioCapture("microphone", onPacket, () => onEnded(), { enhanced: true });
      // A supplied capture explains its own failure (for example, which source was denied).
      void this.capture.ready.catch(error => this.fail(this.createCapture && error instanceof Error && error.message ? error.message : "Microphone access failed. Allow microphone access and restart."));
      // Fetch the speech token and open the socket while the microphone starts; audio queues until the session is ready.
      void this.connect();
    } catch { this.fail("Microphone capture could not start. Check browser permissions."); }
  }

  private packet(packet: ArrayBuffer): void {
    if (this.stopped) return;
    let samples: Int16Array;
    try { samples = packetSamples(packet); } catch { this.fail("Unsupported microphone audio. Restart the session."); return; }
    const level = signalLevel(samples); const now = Date.now();
    // Fast attack, slower recovery; the peak ceiling always wins over smoothing.
    const target = level.rms > 0.00003 ? Math.max(1, Math.min(16, 0.07 / level.rms)) : 1;
    this.gain = Math.min(this.gain + (target - this.gain) * (target > this.gain ? 0.8 : 0.2), level.peak ? 0.95 / level.peak : 16);
    if (++this.frames % 3 === 0) this.onLevel({ ...level, gain: this.gain });
    const heard = level.rms >= speechThreshold(this.recentLevels);
    this.recentLevels.push(level.rms); if (this.recentLevels.length > NOISE_WINDOW_FRAMES) this.recentLevels.shift();
    if (heard && !this.audible) this.onspeechstart?.();
    if (heard) { this.lastAudibleAt = now; this.audible = true; this.silence = 0; if (!this.turnStartedAt) this.turnStartedAt = now - 100; }
    else this.silence++;
    const end = this.audible && this.silence >= END_SILENCE_FRAMES;
    if (end) this.audible = false;
    const bytes = toProviderPcm(samples, this.gain);
    let binary = ""; for (let i = 0; i < bytes.length; i += 8192) binary += String.fromCharCode(...bytes.subarray(i, i + 8192));
    const frame = { data: btoa(binary), end, at: now, voiced: heard };
    if (this.queue.length >= MAX_QUEUED_FRAMES) {
      // A slow first connection (a busy provider) only costs audio from before listening started; it must not end the session.
      if (this.everConnected) { this.fail("Streaming recognition could not keep up before its audio buffer filled. Select Enhanced microphone and restart."); return; }
      this.queue.shift();
    }
    this.queue.push(frame); this.pump();
  }

  private async connect(): Promise<void> {
    if (this.stopped || this.connecting) return;
    this.connecting = true; this.connected = false;
    const request = new AbortController(); this.request = request;
    this.handshake = setTimeout(() => this.fail("Streaming speech recognition timed out. Select Enhanced microphone and restart."), 8000);
    try {
      const mixed = this.languages.length > 1;
      const ticket = await api<StreamingSpeechTicket>("/live/speech-ticket", { ...post(mixed ? { languages: this.languages } : {}), signal: request.signal });
      if (this.stopped || request.signal.aborted) return;
      if (mixed && Array.isArray(ticket.languages) && ticket.languages.length < this.languages.length && !this.languageNoticeShown) {
        this.languageNoticeShown = true;
        this.onStatus("Mixed-language recognition isn’t available right now, so speech is recognized as English.");
      }
      if (typeof ticket.token !== "string" || !ticket.token.startsWith(CLIENT_SECRET_PREFIX) || ticket.token.length > 8192 || !/^[\w-]+$/.test(ticket.token) || !Number.isFinite(ticket.expires_at) || ticket.expires_at <= Date.now()) throw new Error();
      // Browsers cannot set headers on a WebSocket; the realtime API takes the short-lived secret as a subprotocol.
      const ws = new WebSocket(REALTIME_TRANSCRIPTION_URL, ["realtime", `openai-insecure-api-key.${ticket.token}`]);
      this.socket = ws; ws.binaryType = "arraybuffer";
      ws.onopen = () => { /* The session settings travel inside the secret; session.created means ready. */ };
      ws.onmessage = event => { if (this.current(ws)) this.receive(event.data); };
      ws.onerror = () => { /* onclose owns the bounded reconnect and error message. */ };
      ws.onclose = (event?: CloseEvent) => {
        if (!this.current(ws)) return;
        this.releaseSocket();
        // The provider has no per-packet acknowledgement. A broken socket
        // cannot safely replay speech or prove the last words were received.
        // Its close reason tells an account problem (e.g. exhausted quota) apart from a dropped connection.
        this.fail(speechCloseMessage(event?.reason));
      };
    } catch (error) {
      if (this.stopped) return;
      // 503: the server or its provider account cannot serve anyone, so switching microphone mode would not help.
      this.fail(error instanceof ApiError && error.status === 503 ? SPEECH_SERVICE_UNAVAILABLE : "Streaming recognition is unavailable. Select Enhanced microphone and restart.");
    }
  }

  private current(ws: WebSocket): boolean { return !this.stopped && this.socket === ws; }

  private receive(data: unknown): void {
    let event: RealtimeEvent;
    try {
      const raw = typeof data === "string" ? data : data instanceof ArrayBuffer ? new TextDecoder().decode(data) : "";
      if (!raw || raw.length > 262144) throw new Error();
      const parsed: unknown = JSON.parse(raw);
      if (!parsed || typeof parsed !== "object" || Array.isArray(parsed) || typeof (parsed as RealtimeEvent).type !== "string") throw new Error();
      event = parsed as RealtimeEvent;
    } catch { this.fail("The streaming speech service returned an invalid response. Restart the session."); return; }
    switch (event.type) {
      case "session.created": this.sessionReady(); return;
      case "input_audio_buffer.committed": this.acknowledged(event); return;
      case "conversation.item.input_audio_transcription.delta": this.delta(event); return;
      case "conversation.item.input_audio_transcription.completed": this.completed(event); return;
      case "conversation.item.input_audio_transcription.failed": this.transcriptionFailed(event); return;
      case "error": this.providerError(event); return;
      default: return; // Acknowledgements such as conversation.item.added carry nothing the recognizer needs.
    }
  }

  private sessionReady(): void {
    if (this.connected) { this.fail("The streaming speech service returned an invalid response. Restart the session."); return; }
    this.connected = true; this.connecting = false; this.connectedAt = Date.now();
    if (!this.everConnected) {
      // Keep only recent startup audio, so a slow first handshake is not mistaken for a stalled connection.
      this.everConnected = true;
      const oldest = this.connectedAt - STARTUP_BACKLOG_MS; this.queue = this.queue.filter(frame => frame.at >= oldest);
    }
    if (this.handshake) clearTimeout(this.handshake); this.handshake = null;
    this.pump(); if (this.stopped) return;
    // Ready means both halves are live: the socket (now) and the microphone (may still be starting).
    void (this.capture?.ready ?? Promise.resolve()).then(() => {
      if (this.stopped || !this.resolveReady) return;
      this.resolveReady(); this.resolveReady = null; this.rejectReady = null;
      this.onStatus("Streaming microphone active. Speech appears as it is heard; quiet input is amplified.");
    }, () => undefined);
    this.rotation = setInterval(() => this.rotate(), 1000);
    this.deadline = setTimeout(() => this.fail("The speech connection reached its time limit during continuous audio. Restart the session to continue."), SESSION_LIMIT_MS);
  }

  /** Late words for a committed turn can arrive before this; from now on they no longer count as uncommitted speech. */
  private acknowledged(event: RealtimeEvent): void {
    if (typeof event.item_id !== "string") return;
    this.committedItems.add(event.item_id);
    if (this.bufferItem === event.item_id) this.bufferItem = null;
  }

  private delta(event: RealtimeEvent): void {
    if (typeof event.item_id !== "string" || typeof event.delta !== "string") { this.fail("The streaming speech service returned an invalid response. Restart the session."); return; }
    const text = (this.interim.get(event.item_id) ?? "") + event.delta;
    if (text.length > 4000) { this.fail("The streaming speech service returned an invalid response. Restart the session."); return; }
    this.interim.set(event.item_id, text);
    if (!this.committedItems.has(event.item_id)) { this.bufferItem = event.item_id; this.lastDeltaAt = Date.now(); }
    if (text.trim()) this.emit(text.trim(), false);
  }

  private completed(event: RealtimeEvent): void {
    if (typeof event.item_id !== "string" || typeof event.transcript !== "string" || event.transcript.length > 4000) { this.fail("The streaming speech service returned an invalid response. Restart the session."); return; }
    // An empty final after interim words keeps those words, so a question already on screen is not lost.
    this.finish(event.item_id, event.transcript.trim() || (this.interim.get(event.item_id) ?? "").trim());
  }

  /** A failed item keeps the words already heard, so the question is not lost. */
  private transcriptionFailed(event: RealtimeEvent): void {
    if (typeof event.item_id !== "string") return;
    this.finish(event.item_id, (this.interim.get(event.item_id) ?? "").trim());
  }

  private finish(item: string, text: string): void {
    this.interim.delete(item);
    if (this.bufferItem === item) this.bufferItem = null;
    if (this.committedItems.delete(item)) this.unfinishedCommits = Math.max(0, this.unfinishedCommits - 1);
    if (text) this.emit(text, true);
    else this.turnStartedAt = 0;
  }

  private providerError(event: RealtimeEvent): void {
    // Committing an empty buffer only means the turn was already sent; it does not affect the session.
    if (event.error?.code === "input_audio_buffer_commit_empty") { this.unfinishedCommits = Math.max(0, this.unfinishedCommits - 1); return; }
    this.fail(speechCloseMessage(event.error?.message));
  }

  private emit(text: string, final: boolean): void {
    this.onresult?.({ resultIndex: 0, results: [{ 0: { transcript: text }, isFinal: final, length: 1 }], audio_start_ms: this.turnStartedAt || Date.now(), audio_end_ms: this.lastAudibleAt || Date.now() });
    if (final) { this.turnStartedAt = 0; this.onend?.(); }
  }

  private send(frame: Frame): void {
    const ws = this.socket;
    if (!ws || ws.readyState !== WebSocket.OPEN || Date.now() - frame.at > 6000) { this.fail("The speech connection cannot keep up with microphone audio. Restart the session."); return; }
    try {
      ws.send(JSON.stringify({ type: "input_audio_buffer.append", audio: frame.data }));
      this.bufferFrames++; if (frame.voiced) this.bufferVoiced = true;
      const providerOnly = !this.bufferVoiced && this.bufferItem !== null && !this.audible && Date.now() - this.lastDeltaAt >= PROVIDER_ONLY_COMMIT_MS;
      if (frame.end || providerOnly) this.commit(ws);
      else if (!this.bufferVoiced && this.bufferItem === null && this.bufferFrames >= IDLE_CLEAR_FRAMES) {
        ws.send(JSON.stringify({ type: "input_audio_buffer.clear" })); this.resetBuffer();
      }
    } catch { this.fail("Microphone audio could not reach speech recognition. Restart the session."); }
  }

  /** Ends the provider's turn now, so its final transcript does not wait for more audio. */
  private commit(ws: WebSocket): void {
    ws.send(JSON.stringify({ type: "input_audio_buffer.commit" }));
    this.unfinishedCommits++; this.resetBuffer();
  }

  private resetBuffer(): void { this.bufferFrames = 0; this.bufferVoiced = false; this.bufferItem = null; }

  private pump(): void {
    if (this.stopped || !this.connected || this.pumpTimer || !this.queue.length) return;
    if (Date.now() - this.queue[0].at > 6000) { this.fail("The speech connection cannot keep up with microphone audio. Restart the session."); return; }
    // Send the startup backlog in small batches (not one frame per tick) while the socket keeps up.
    // Later microphone frames join the same queue and cannot overtake them.
    for (let sent = 0; sent < 10 && this.queue.length && !this.stopped && this.socket && this.socket.bufferedAmount <= 64000; sent++) this.send(this.queue.shift()!);
    if (!this.stopped && this.queue.length) this.pumpTimer = setTimeout(() => { this.pumpTimer = null; this.pump(); }, 20);
  }

  private rotate(): void {
    if (Date.now() - this.connectedAt >= RENEW_AFTER_MS && this.safeBoundary()) this.renew();
  }
  /** Renewing drops the uncommitted buffer and any transcript still on its way, so both must be empty. */
  private safeBoundary(): boolean {
    return !this.unfinishedCommits && !this.bufferVoiced && this.bufferItem === null
      && !this.audible && !this.queue.length && Date.now() - this.lastAudibleAt > 2000;
  }
  private renew(): void {
    this.releaseSocket(); this.resetBuffer(); this.interim.clear(); this.committedItems.clear(); this.unfinishedCommits = 0;
    void this.connect();
  }
  private releaseSocket(): void {
    this.connected = false; this.connecting = false;
    if (this.handshake) clearTimeout(this.handshake); this.handshake = null;
    if (this.rotation) clearInterval(this.rotation); this.rotation = null;
    if (this.deadline) clearTimeout(this.deadline); this.deadline = null;
    if (this.pumpTimer) clearTimeout(this.pumpTimer); this.pumpTimer = null;
    const ws = this.socket; this.socket = null;
    if (ws) { ws.onopen = null; ws.onmessage = null; ws.onerror = null; ws.onclose = null; try { ws.close(); } catch { /* Capture disposal must continue. */ } }
  }
  private fail(detail: string): void {
    if (this.stopped) return;
    const reject = this.rejectReady; this.rejectReady = null;
    this.stop(); reject?.(new Error(detail)); this.onerror?.({ error: "audio-capture", detail });
  }
  stop(): void {
    if (this.stopped) return;
    this.stopped = true; this.request?.abort(); this.request = null;
    this.releaseSocket(); this.queue = []; this.capture?.stop(); this.capture = null;
    this.rejectReady?.(new Error("Speech capture stopped.")); this.resolveReady = null; this.rejectReady = null;
  }
}
