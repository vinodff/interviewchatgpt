import { api, ApiError, post } from "./api";
import { AudioCapture } from "./capture";
import { packetSamples, signalLevel } from "./quiet-audio";
import { SPEECH_SERVICE_UNAVAILABLE, speechCloseMessage, streamingSpeechSetup, type StreamingSpeechTicket } from "./streaming-speech-config";
import type { MicrophoneLevel } from "./enhanced-recognition";
import type { CaptureFactory, PacketCapture } from "./desktop-audio";

type SpeechResult = { 0: { transcript: string }; isFinal: boolean; length: number };
type SpeechEvent = { resultIndex: number; results: SpeechResult[]; audio_start_ms: number; audio_end_ms: number };
type Frame = { data: string; end: boolean; at: number; voiced: boolean };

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
/** Silent frames in a row that end a turn locally, so the provider finalizes without waiting on its own timer. */
const END_SILENCE_FRAMES = 4;
/** Audio that may wait for the socket: six seconds of 100 ms frames. */
const MAX_QUEUED_FRAMES = 60;
/** Startup audio kept when the first connection is slow; older frames would count as a stalled connection. */
const STARTUP_BACKLOG_MS = 5000;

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
  private pendingTranscript = false;
  private sentFrames = 0;
  private lastVoicedFrame = 0;
  private confirmedAudioEnd = 0;
  private cloudActive = false;
  private cloudStarts = 0;
  private cloudEnds = 0;
  private cloudFinals = 0;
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
      // Fetch the speech token and open the socket while the microphone starts; audio queues until setup completes.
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
    if (heard) { this.lastAudibleAt = now; this.audible = true; this.silence = 0; if (!this.turnStartedAt) this.turnStartedAt = now - 100; }
    else this.silence++;
    const end = this.audible && this.silence >= END_SILENCE_FRAMES;
    if (end) this.audible = false;
    const bytes = new Uint8Array(samples.length * 2); const view = new DataView(bytes.buffer);
    samples.forEach((sample, index) => view.setInt16(index * 2, Math.round(sample * this.gain), true));
    const frame = { data: btoa(String.fromCharCode(...bytes)), end, at: now, voiced: heard };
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
      const ticket = await api<StreamingSpeechTicket>("/live/speech-ticket", { ...post({}), signal: request.signal });
      if (this.stopped || request.signal.aborted) return;
      if (typeof ticket.token !== "string" || !ticket.token.startsWith("auth_tokens/") || ticket.token.length > 8192 || !Number.isFinite(ticket.expires_at) || ticket.expires_at <= Date.now()) throw new Error();
      const ws = new WebSocket(`wss://generativelanguage.googleapis.com/ws/google.ai.generativelanguage.v1beta.GenerativeService.BidiGenerateContentConstrained?access_token=${encodeURIComponent(ticket.token)}`);
      this.socket = ws; ws.binaryType = "arraybuffer";
      ws.onopen = () => { if (this.current(ws)) { try { ws.send(JSON.stringify({ setup: streamingSpeechSetup() })); } catch { this.fail("Streaming speech setup failed. Restart the session."); } } };
      ws.onmessage = event => { if (this.current(ws)) this.receive(event.data); };
      ws.onerror = () => { /* onclose owns the bounded reconnect and error message. */ };
      ws.onclose = (event?: CloseEvent) => {
        if (!this.current(ws)) return;
        this.releaseSocket();
        // The provider has no per-packet acknowledgement. A broken socket
        // cannot safely replay speech or prove the last words were received.
        // Its close reason tells an account problem (e.g. depleted credits) apart from a dropped connection.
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
    try {
      const raw = typeof data === "string" ? data : data instanceof ArrayBuffer ? new TextDecoder().decode(data) : "";
      if (!raw || raw.length > 65536) throw new Error();
      const message = JSON.parse(raw);
      if (!message || typeof message !== "object" || Array.isArray(message) || message.error) throw new Error();
      if (message.setupComplete) {
        if (this.connected) throw new Error();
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
        // Renew at a quiet boundary before the provider's ten-minute connection limit.
        this.rotation = setInterval(() => this.rotate(), 1000);
        this.deadline = setTimeout(() => this.fail("The speech connection reached its time limit during continuous audio. Restart the session to continue."), 9.5 * 60000);
      }
      const content = message.serverContent;
      if (content?.inputTranscription) this.transcript(content.inputTranscription.text, true);
      else if (content?.interimInputTranscription) this.transcript(content.interimInputTranscription.text, false);
      const activity = message.voiceActivity;
      if (activity?.type === "ACTIVITY_START") { this.cloudActive = true; this.cloudStarts++; }
      if (activity?.type === "ACTIVITY_END") {
        this.cloudActive = false; this.cloudEnds++;
        if (typeof activity.audioOffset === "string" && /^\d+(?:\.\d+)?s$/.test(activity.audioOffset)) {
          const seconds = Number(activity.audioOffset.slice(0, -1));
          if (seconds <= this.sentFrames / 10 + 0.1) this.confirmedAudioEnd = Math.max(this.confirmedAudioEnd, seconds);
        }
      }
      if (message.goAway && !this.stopped) {
        if (this.safeBoundary()) this.renew();
        else this.fail("The speech provider is renewing its connection. Restart and repeat the last question.");
      }
    } catch { this.fail("The streaming speech service returned an invalid response. Restart the session."); }
  }

  private transcript(value: unknown, final: boolean): void {
    if (typeof value !== "string" || value.length > 4000) throw new Error();
    const text = value.trim();
    if (final) {
      if (!text && this.pendingTranscript) throw new Error();
      this.pendingTranscript = false; this.cloudFinals++;
    }
    if (!text) { if (final) this.turnStartedAt = 0; return; }
    this.pendingTranscript = !final;
    this.onresult?.({ resultIndex: 0, results: [{ 0: { transcript: text }, isFinal: final, length: 1 }], audio_start_ms: this.turnStartedAt || Date.now(), audio_end_ms: this.lastAudibleAt || Date.now() });
    if (final) { this.turnStartedAt = 0; this.onend?.(); }
  }

  private send(frame: Frame): void {
    const ws = this.socket;
    if (!ws || ws.readyState !== WebSocket.OPEN || Date.now() - frame.at > 6000) { this.fail("The speech connection cannot keep up with microphone audio. Restart the session."); return; }
    try {
      ws.send(JSON.stringify({ realtimeInput: { audio: { data: frame.data, mimeType: "audio/pcm;rate=16000" } } }));
      this.sentFrames++; if (frame.voiced) this.lastVoicedFrame = this.sentFrames;
      if (frame.end) ws.send(JSON.stringify({ realtimeInput: { audioStreamEnd: true } }));
    } catch { this.fail("Microphone audio could not reach speech recognition. Restart the session."); }
  }

  private pump(): void {
    if (this.stopped || !this.connected || this.pumpTimer || !this.queue.length) return;
    if (Date.now() - this.queue[0].at > 6000) { this.fail("The speech connection cannot keep up with microphone audio. Restart the session."); return; }
    // Send the startup backlog in small batches (not one frame per tick) while the socket keeps up.
    // Later microphone frames join the same queue and cannot overtake them.
    for (let sent = 0; sent < 10 && this.queue.length && !this.stopped && this.socket && this.socket.bufferedAmount <= 64000; sent++) this.send(this.queue.shift()!);
    if (!this.stopped && this.queue.length) this.pumpTimer = setTimeout(() => { this.pumpTimer = null; this.pump(); }, 20);
  }

  private rotate(): void {
    if (Date.now() - this.connectedAt >= 8 * 60000 && this.safeBoundary()) this.renew();
  }
  private safeBoundary(): boolean {
    // A delayed final for an OLD turn cannot acknowledge newer voiced frames.
    // The provider's VAD audio offset must cover all locally detected speech.
    return !this.pendingTranscript && !this.cloudActive && !this.audible && !this.queue.length
      && this.cloudStarts === this.cloudEnds && this.cloudStarts === this.cloudFinals
      && this.lastVoicedFrame / 10 <= this.confirmedAudioEnd && Date.now() - this.lastAudibleAt > 2000;
  }
  private renew(): void {
    this.releaseSocket(); this.sentFrames = 0; this.lastVoicedFrame = 0; this.confirmedAudioEnd = 0; this.cloudActive = false;
    this.cloudStarts = 0; this.cloudEnds = 0; this.cloudFinals = 0;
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
