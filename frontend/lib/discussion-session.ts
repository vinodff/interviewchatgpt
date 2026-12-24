import { api, messageOf, post } from "./api";
import { DesktopAudioCapture, type AudioSource } from "./desktop-audio";
import { discussionActions, invitationAction, turnCue, type DiscussionAction, type DiscussionLine,
  type DiscussionResult, type DiscussionReview, type DiscussionView } from "./discussion";
import type { DesktopSetup } from "./desktop-setup";
import type { LocalEvent } from "./live-controller";
import type { LiveMessage } from "./protocol";
import { StreamingRecognition } from "./streaming-recognition";
import { speechLanguageCodes } from "./streaming-speech-config";

const GRACE_MS = 850;
type Callbacks = {
  notify: (event: LiveMessage | LocalEvent) => void;
  change: (value: DiscussionView) => void;
  save: (id: string, question: string, answer: string, started: number) => void;
  fail: (message: string) => void;
};

export class DiscussionSession {
  private readonly settings;
  private view: DiscussionView;
  private captures: Partial<Record<AudioSource, DesktopAudioCapture>> = {};
  private channels: StreamingRecognition[] = [];
  private pending?: ReturnType<typeof setTimeout>;
  private settling?: ReturnType<typeof setTimeout>;
  private request?: AbortController;
  private automatic = false;
  private stopped = false;
  private interrupted = false;
  private lastHandoff = "";
  private handoffAt = 0;
  private lines: DiscussionLine[] = [];
  private ids = { microphone: 0, system: 0 };
  private outstanding = false;
  private missed = 0;
  private interruptions = 0;
  private turns = 0;
  private seconds = 0;
  private micStarted = 0;
  private micInterim = false;
  private micFinished = 0;
  private lastDraft = "";

  constructor(private setup: DesktopSetup, system: boolean, private callbacks: Callbacks, private browserMic = false) {
    this.settings = { ...setup.discussion, shared: browserMic || !system || setup.discussion.shared };
    this.view = { cue: this.idleCue(), draft: "", busy: false, detail: "", topic: this.settings.topic.trim(), shared: this.settings.shared };
  }

  // A browser can hear an explicit invitation without identifying the person speaking.
  // Desktop room mode and an unexpected loss of the call channel stay manual.
  private cueFor(text: string) {
    return turnCue(text, this.browserMic ? { ...this.settings, shared: false } : this.settings, this.turns > 0);
  }
  private idleCue() { return this.cueFor(""); }
  private change(patch: Partial<DiscussionView>) {
    this.view = { ...this.view, ...patch };
    if (!this.stopped) this.callbacks.change(this.view);
  }

  start() {
    this.change({});
    const sources: AudioSource[] = this.settings.shared ? ["microphone"] : ["microphone", "system"];
    for (const source of sources) {
      if (this.stopped) break;
      const mic = source === "microphone";
      const speech = new StreamingRecognition(() => {}, detail => {
        if (!this.stopped && detail.includes("Mixed-language")) this.callbacks.notify({ type: "local", error: detail });
      }, (packet, ended) => {
        const capture = new DesktopAudioCapture(packet, ended, {
          includeMicrophone: mic, includeSystem: !mic, microphoneId: this.setup.microphoneId || undefined,
        });
        this.captures[source] = capture;
        return capture;
      });
      speech.languages = speechLanguageCodes(this.setup.speechLanguage);
      speech.onspeechstart = () => this.speechStarted(source);
      speech.onresult = event => {
        const result = event.results[event.resultIndex];
        this.hear(source, result[0].transcript, result.isFinal, event.audio_start_ms, event.audio_end_ms);
      };
      speech.onerror = e => {
        if (this.stopped) return;
        if (!mic) {
          this.cancel();
          this.settings.shared = true;
          this.change({ cue: "Confirm turn", draft: "", shared: true });
          this.callbacks.notify({ type: "local", phase: "listening", error: "Call audio unavailable. Using shared mic mode. Choose My turn to ask." });
        } else this.callbacks.fail(e.detail || "Microphone disconnected.");
      };
      this.channels.push(speech);
      speech.start();
    }
    void Promise.all(this.channels.map(channel => channel.ready)).then(() => {
      if (!this.stopped) this.callbacks.notify({ type: "local", phase: "listening", detail: "" });
    }, () => { /* Each channel reports its own error above. */ });
  }

  levels() {
    return { microphone: this.captures.microphone?.levels().microphone ?? null,
      system: this.captures.system?.levels().system ?? null };
  }
  setSource(source: AudioSource, on: boolean) {
    this.captures[source]?.setEnabled(source, on);
    if (!on) this.dismiss();
  }
  private cancel() {
    clearTimeout(this.pending);
    this.pending = undefined;
    this.request?.abort();
    this.request = undefined;
    this.automatic = false;
    this.change({ busy: false });
  }
  dismiss() {
    this.cancel();
    this.interrupted = false;
    this.change({ cue: this.idleCue(), draft: "", detail: "" });
  }
  stop() {
    this.stopped = true;
    this.cancel();
    clearTimeout(this.settling);
    for (const channel of this.channels) channel.stop();
  }

  private speechStarted(source: AudioSource) {
    if (this.stopped || (this.settings.shared && !this.browserMic) || this.captures[source]?.isEnabled(source) === false) return;
    if (source === "microphone" && !this.browserMic) {
      this.micInterim = true;
      this.interrupted = false;
      if (this.automatic || this.pending) this.cancel();
      this.change({ cue: "Speaking" });
      clearTimeout(this.settling);
      this.settling = setTimeout(() => {
        this.micInterim = false;
        if (this.view.cue === "Speaking") this.change({ cue: this.idleCue() });
      }, 2400);
    } else if (this.pending || this.automatic) {
      this.cancel();
      this.interrupted = true;
      this.interruptions++;
      this.change({ cue: "Hold", draft: "" });
    }
  }

  hear(source: AudioSource, text: string, final: boolean, start = Date.now(), end = Date.now()) {
    if (this.stopped || !text.trim() || this.captures[source]?.isEnabled(source) === false) return;
    const self = source === "microphone" && !this.settings.shared;
    if (final && !self && text === this.lastHandoff && Date.now() - this.handoffAt < 4000) return;
    const id = source + "-" + this.ids[source];
    this.callbacks.notify({ type: "transcript", id, text, final, role: self ? "user" : "unknown" });
    this.speechStarted(source);
    if (!final) return;
    this.ids[source]++;
    const previous = this.lines.at(-1);
    this.lines.push({ speaker: this.settings.shared ? "room" : self ? "you" : "group", text: text.slice(0, 900) });
    if (this.lines.length > 160) this.lines.shift();
    if (self) {
      this.micInterim = false;
      this.micStarted = start;
      this.micFinished = end;
      if (previous?.speaker !== "you") this.turns++;
      this.seconds += end - start > 100 ? (end - start) / 1000 : text.split(/\s+/).length / 2.4;
      this.outstanding = false;
      this.lastHandoff = "";
      return;
    }
    const cue = this.cueFor(text);
    this.handoffAt = Date.now();
    this.lastHandoff = cue === "Your turn" ? text : "";
    const simultaneous = !this.settings.shared && cue === "Your turn" && (this.channels[0]?.speakingNow ||
      this.micInterim || (start < this.micFinished && end > this.micStarted));
    const overlap = this.interrupted || simultaneous;
    this.interrupted = false;
    if (this.outstanding && !overlap) { this.missed++; this.outstanding = false; }
    const keepDraft = this.request || (this.settings.shared && cue !== "Your turn");
    this.change({ cue: overlap ? "Hold" : cue, ...(keepDraft ? {} : { draft: "", detail: "" }) });
    if (overlap || cue !== "Your turn" || this.request) return;
    this.outstanding = true;
    this.pending = setTimeout(() => {
      this.pending = undefined;
      if (this.channels.some(channel => channel.speakingNow)) {
        this.change({ cue: "Hold" });
        return;
      }
      void this.suggest(invitationAction(text), true);
    }, GRACE_MS);
  }

  // Keep early framing, actual contributions and the current exchange in chronological order.
  private context() {
    const own = this.lines.filter(line => line.speaker === "you").slice(-6);
    return this.lines.filter((line, i) => i < 2 || own.includes(line) || i >= this.lines.length - 22)
      .map(line => ({ ...line, text: line.text.slice(0, 600) }));
  }
  review(): DiscussionReview {
    return { shared: this.settings.shared, seconds: Math.round(this.seconds), turns: this.turns,
      missed: this.missed + Number(this.outstanding), interruptions: this.interruptions,
      topic: this.view.topic, lines: this.context() };
  }

  async suggest(action: DiscussionAction, automatic = false) {
    if (this.stopped) return;
    this.cancel();
    if (!this.lines.length && !this.view.topic) {
      this.change({ detail: "Wait for a point or set a topic before starting." });
      return;
    }
    const request = new AbortController();
    this.request = request;
    this.automatic = automatic;
    const question = this.lines.at(-1)?.text || this.view.topic;
    const started = Date.now();
    this.change({ busy: true, detail: "", action });
    try {
      const result = await api<DiscussionResult>("/live/discussion", {
        ...post({ action, topic: this.view.topic, language: this.setup.language, seconds: this.settings.seconds,
          draft: automatic ? "" : this.lastDraft, lines: this.context() }), signal: request.signal,
      });
      if (request.signal.aborted || this.stopped) return;
      const generation_id = crypto.randomUUID();
      this.lastDraft = result.answer;
      this.change({ draft: result.answer, topic: this.settings.topic.trim() || result.topic || this.view.topic });
      const title = discussionActions[action] + " · " + question;
      this.callbacks.notify({ type: "question", generation_id, question: title, keywords: [] });
      this.callbacks.notify({ type: "answer_complete", generation_id, answer: result.answer, evidence: [], keywords: [], latency_ms: Date.now() - started });
      this.callbacks.save(generation_id, title, result.answer, started);
    } catch (error) {
      if (!request.signal.aborted) this.change({ detail: messageOf(error) });
    } finally {
      if (this.request === request) {
        this.request = undefined;
        this.automatic = false;
        this.change({ busy: false });
      }
    }
  }
}
