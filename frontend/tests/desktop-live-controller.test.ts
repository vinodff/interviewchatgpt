import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const doubles = vi.hoisted(() => ({ api: vi.fn(), stream: vi.fn(), captureStart: vi.fn() }));
vi.mock("../lib/api", async importOriginal => ({ ...await importOriginal<typeof import("../lib/api")>(), api: doubles.api, streamApi: doubles.stream }));
vi.mock("../lib/capture", () => ({ AudioCapture: class {
  ready = Promise.resolve();
  constructor(mode: string) { doubles.captureStart(mode); }
  stop() { /* stopped */ }
} }));
import { LiveController, type LocalEvent } from "../lib/live-controller";
import type { LiveMessage } from "../lib/protocol";
import { forgetKnowledge } from "../lib/knowledge-cache";

class FakeRecognition {
  static instances: FakeRecognition[] = [];
  continuous = false; interimResults = false; lang = "";
  onresult: ((event: unknown) => void) | null = null;
  onerror: ((event: { error?: string }) => void) | null = null;
  onend: (() => void) | null = null;
  constructor() { FakeRecognition.instances.push(this); }
  start() { /* listening */ }
  stop() { /* stopped */ }
}
const memoryStorage = () => { const store = new Map<string, string>(); return { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => { store.set(k, String(v)); }, removeItem: (k: string) => { store.delete(k); }, clear: () => store.clear() }; };
const finalSpeech = (text: string) => ({ resultIndex: 0, results: { length: 1, 0: { 0: { transcript: text }, isFinal: true, length: 1 } } });
const answers = (notify: ReturnType<typeof vi.fn>) => notify.mock.calls.map(([event]) => event as LiveMessage | LocalEvent).filter((event): event is Extract<LiveMessage, { type: "answer_complete" }> => event.type === "answer_complete");
const askedQuestions = () => doubles.stream.mock.calls.filter(([path]) => path === "/live/answer").map(([, options]) => JSON.parse(String((options as RequestInit).body)).question);

beforeEach(() => {
  forgetKnowledge();
  vi.useFakeTimers(); vi.clearAllMocks(); FakeRecognition.instances = [];
  vi.stubEnv("NEXT_PUBLIC_WORKSPACE_MODE", "browser");
  vi.stubGlobal("window", { location: { protocol: "http:", host: "localhost:3001", hostname: "localhost" }, localStorage: memoryStorage(), SpeechRecognition: FakeRecognition });
  doubles.api.mockImplementation(async (path: string) => {
    if (path === "/live/answer") return { requests_answer: true, speaker_role: "interviewer", question: "What is a queue?", answer: "A queue processes items first in, first out.", evidence: [], keywords: [] };
    if (path === "/live/analyze") return { question: "Reverse a list in Python", answer: "```python\nxs[::-1]\n```" };
    if (path === "/live/speech-ticket") return { token: "ek_unit-test", expires_at: Date.now() + 60000 };
    return undefined;
  });
  doubles.stream.mockImplementation(async (path: string, options: RequestInit, onEvent: (value: unknown) => void) => {
    const result = await doubles.api(path, options);
    onEvent({ type: "complete", ...result });
  });
});
afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); vi.unstubAllEnvs(); });

async function startDesktop(notify = vi.fn(), options: Parameters<LiveController["start"]>[3] = {}) {
  const live = new LiveController(notify, vi.fn());
  await live.start("microphone", "Desktop", true, { keepListeningInBackground: true, ...options });
  return { live, notify, rec: FakeRecognition.instances[0] };
}

describe("desktop auto-answer switch", () => {
  it("holds a heard question until Answer is pressed, without echoing it as a new transcript", async () => {
    const { live, notify, rec } = await startDesktop(vi.fn(), { autoAnswer: false });
    rec.onresult?.(finalSpeech("What is a queue?")); await vi.advanceTimersByTimeAsync(1500);
    expect(askedQuestions()).toEqual([]);
    expect(notify).toHaveBeenCalledWith({ type: "local", pendingQuestion: "What is a queue?" });
    const transcriptsBefore = notify.mock.calls.filter(([event]) => event.type === "transcript").length;
    expect(live.answerLatest("ignored fallback")).toBe(true);
    await vi.advanceTimersByTimeAsync(100);
    expect(askedQuestions()).toEqual(["What is a queue?"]);
    expect(notify.mock.calls.filter(([event]) => event.type === "transcript")).toHaveLength(transcriptsBefore);
    expect(answers(notify)).toHaveLength(1);
    await live.stop();
  });

  it("uses the caller's transcript when nothing is pending, and reports when there is nothing to answer", async () => {
    const { live } = await startDesktop(vi.fn(), { autoAnswer: false });
    expect(live.answerLatest("")).toBe(false);
    expect(live.answerLatest("Explain recursion")).toBe(true);
    await vi.advanceTimersByTimeAsync(100);
    expect(askedQuestions()).toEqual(["Explain recursion"]);
    await live.stop();
  });

  it("answers automatically again once auto-answer is switched back on", async () => {
    const { live, rec } = await startDesktop(vi.fn(), { autoAnswer: false });
    live.setAutoAnswer(true);
    rec.onresult?.(finalSpeech("What is a stack?")); await vi.advanceTimersByTimeAsync(1500);
    expect(askedQuestions()).toEqual(["What is a stack?"]);
    await live.stop();
  });
});

describe("desktop evidence scope", () => {
  it("loads no knowledge at all when the session has no resume or documents", async () => {
    const { live } = await startDesktop(vi.fn(), { knowledgeSources: [] });
    live.askQuestion("Tell me about your project"); await vi.advanceTimersByTimeAsync(500);
    expect(doubles.api.mock.calls.some(([path]) => String(path).startsWith("/knowledge/"))).toBe(false);
    await live.stop();
  });

  it("loads only the selected sources, once, when the session starts", async () => {
    const { live } = await startDesktop(vi.fn(), { knowledgeSources: ["11111111-1111-1111-1111-111111111111"] });
    live.askQuestion("Tell me about your project"); await vi.advanceTimersByTimeAsync(500);
    live.askQuestion("What is a deadlock?"); await vi.advanceTimersByTimeAsync(500);
    const loads = doubles.api.mock.calls.map(([path]) => String(path)).filter(path => path.startsWith("/knowledge/"));
    expect(loads).toEqual(["/knowledge/chunks?sources=11111111-1111-1111-1111-111111111111"]);
    await live.stop();
  });
});

describe("desktop capture and background listening", () => {
  it("keeps listening when the window is hidden instead of stopping the session", async () => {
    const listeners = vi.fn();
    vi.stubGlobal("document", { hidden: true, addEventListener: listeners, removeEventListener: vi.fn() });
    const { live } = await startDesktop();
    expect(listeners).not.toHaveBeenCalledWith("visibilitychange", expect.anything());
    await live.stop();
    const { live: web } = await startDesktop(vi.fn(), { keepListeningInBackground: false });
    expect(listeners).toHaveBeenCalledWith("visibilitychange", expect.any(Function));
    await web.stop();
  });

  it("feeds streaming recognition from the supplied capture instead of opening the plain microphone", async () => {
    const stop = vi.fn();
    const createCapture = vi.fn(() => ({ ready: Promise.resolve(), stop }));
    const { live } = await startDesktop(vi.fn(), { streamingMicrophone: true, createCapture });
    expect(createCapture).toHaveBeenCalledOnce();
    expect(doubles.captureStart).not.toHaveBeenCalled();
    await live.stop();
    expect(stop).toHaveBeenCalled();
  });
});

describe("desktop one-tap follow-ups", () => {
  it("sends explicit spoken rewrites to the model each time, even for a cached topic", async () => {
    const { live } = await startDesktop();
    const questions = ["What is a queue?", "What is a queue again?", "What is a queue again?"];
    for (const question of questions) {
      live.askQuestion(question);
      await vi.advanceTimersByTimeAsync(500);
    }
    expect(askedQuestions()).toEqual(questions);
    await live.stop();
  });

  it("keeps candidate-only notes out of the cache and subsequent context", async () => {
    const { live, notify } = await startDesktop();
    doubles.api.mockImplementation(async (path: string) => path === "/live/answer"
      ? { requests_answer: true, speaker_role: "interviewer", question: "What is Python?", answer: "[For you] Which project?", evidence: [] }
      : undefined);
    for (const question of ["What is Python?", "What is Python?", "Explain that again.", "Explain that again."]) {
      live.askQuestion(question);
      await vi.advanceTimersByTimeAsync(500);
    }
    expect(askedQuestions()).toHaveLength(4);
    expect(answers(notify)).toHaveLength(4);
    const calls = doubles.stream.mock.calls.filter(([path]) => path === "/live/answer");
    expect(JSON.parse(calls[3][1].body).interview_context.recent_exchanges).toEqual([]);
    await live.stop();
  });

  it("sends the selected answer even after its exchange has rolled out of memory", async () => {
    const { live } = await startDesktop();
    const selected = { id: "old", question: "What is polymorphism?", answer: "One interface, many forms." };
    live.askQuestion("What is a queue?");
    await vi.advanceTimersByTimeAsync(500);
    live.askQuestion("Follow-up rewrite — shorter: [What is polymorphism?]", false, true, selected);
    await vi.advanceTimersByTimeAsync(500);
    const call = doubles.stream.mock.calls.filter(([path]) => path === "/live/answer").at(-1)!;
    expect(JSON.parse(call[1].body).interview_context.selected_answer).toEqual({ ...selected, complete: true });
    await live.stop();
  });

  it("generates a new answer for Shorter instead of replaying the cached original", async () => {
    doubles.api.mockImplementation(async (path: string, options?: RequestInit) => {
      if (path !== "/live/answer") return undefined;
      const body = JSON.parse(String(options?.body || "{}"));
      if (String(body.question || "").includes("Follow-up rewrite")) {
        return { requests_answer: true, speaker_role: "interviewer", question: "Shorter polymorphism", answer: "One interface, many forms.", evidence: [], keywords: [] };
      }
      return { requests_answer: true, speaker_role: "interviewer", question: "What is polymorphism in OOP?", answer: "Polymorphism lets one interface take many forms across classes.", evidence: [], keywords: [] };
    });
    const { live, notify } = await startDesktop();
    live.askQuestion("What is polymorphism in OOP?"); await vi.advanceTimersByTimeAsync(500);
    expect(answers(notify)).toHaveLength(1);
    live.askQuestion('Follow-up rewrite — shorter: take your previous answer about [What is polymorphism in OOP?] and rewrite it in two or three sentences I can say out loud. Do not repeat the long version.', false);
    await vi.advanceTimersByTimeAsync(500);
    // Without forceGenerate this would replay the long cached answer and never call /live/answer again.
    live.askQuestion('Follow-up rewrite — shorter: take your previous answer about [What is polymorphism in OOP?] and rewrite it in two or three sentences I can say out loud. Do not repeat the long version.', false, true);
    await vi.advanceTimersByTimeAsync(500);
    expect(askedQuestions().filter(question => question.includes("Follow-up rewrite"))).toHaveLength(1);
    expect(answers(notify).map(item => item.answer)).toEqual([
      "Polymorphism lets one interface take many forms across classes.",
      "Polymorphism lets one interface take many forms across classes.",
      "One interface, many forms.",
    ]);
    await live.stop();
  });
});

describe("desktop screen analysis", () => {
  it("delivers the on-screen task as a question with its answer and saves the turn", async () => {
    const { live, notify } = await startDesktop();
    await live.analyzeImage({ image: "AAAA", mime: "image/jpeg" });
    const analyze = doubles.stream.mock.calls.find(([path]) => path === "/live/analyze");
    expect(JSON.parse(String((analyze?.[1] as RequestInit).body))).toMatchObject({ image: "AAAA", mime: "image/jpeg" });
    expect(notify).toHaveBeenCalledWith(expect.objectContaining({ type: "question", question: "Reverse a list in Python" }));
    expect(answers(notify)[0]?.answer).toContain("xs[::-1]");
    await live.stop();
  });

  it("sends the parts of a long question together, in order", async () => {
    const { live, notify } = await startDesktop();
    await live.analyzeImage([{ image: "AAAA", mime: "image/jpeg" }, { image: "BBBB", mime: "image/jpeg" }]);
    const analyze = doubles.stream.mock.calls.find(([path]) => path === "/live/analyze");
    const body = JSON.parse(String((analyze?.[1] as RequestInit).body));
    expect(body.images).toEqual([{ image: "AAAA", mime: "image/jpeg" }, { image: "BBBB", mime: "image/jpeg" }]);
    expect(body.image).toBeUndefined();
    expect(notify).toHaveBeenCalledWith(expect.objectContaining({ type: "local", detail: "Reading 2 screens…" }));
    expect(answers(notify)[0]?.answer).toContain("xs[::-1]");
    await live.stop();
  });

  it("explains when nothing on screen could be answered", async () => {
    doubles.api.mockImplementation(async (path: string) => path === "/live/analyze" ? { question: "", answer: "" } : undefined);
    const { live, notify } = await startDesktop();
    await live.analyzeImage({ image: "AAAA", mime: "image/png" });
    expect(answers(notify)).toHaveLength(0);
    expect(notify).toHaveBeenCalledWith(expect.objectContaining({ type: "local", error: "No question or task was found on your screen." }));
    await live.stop();
  });
});

describe("MCQ (screen-only) sessions", () => {
  it("starts at once with nothing listening and no timed server session", async () => {
    const notify = vi.fn();
    const live = new LiveController(notify, vi.fn());
    const createCapture = vi.fn();
    await live.start("microphone", "MCQ test", true, { screenOnly: true, createCapture });
    expect(notify).toHaveBeenCalledWith({ type: "local", phase: "listening", detail: "", error: "" });
    expect(FakeRecognition.instances).toHaveLength(0);
    expect(createCapture).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(60_000);
    // No session record to bill by time, no usage heartbeat, no knowledge load.
    expect(doubles.api.mock.calls.map(([path]) => String(path)).filter(path => path.startsWith("/sessions") || path.startsWith("/knowledge"))).toEqual([]);
    await live.stop();
  });

  it("answers screenshots and passes on the minutes the server charged", async () => {
    const onUsage = vi.fn();
    const live = new LiveController(vi.fn(), vi.fn(), onUsage);
    await live.start("microphone", "MCQ test", true, { screenOnly: true });
    live.setPreferences({ session_type: "mcq" });
    doubles.stream.mockImplementationOnce(async (_path: string, _options: RequestInit, onEvent: (value: unknown) => void) => {
      onEvent({ type: "complete", question: "1 question", answer: "Q1: B) 42 — the loop runs six times.", user: { id: "u1", minutes_used: 3, minute_limit: 10 }, charged_minutes: 1 });
    });
    await live.analyzeImage({ image: "AAAA", mime: "image/jpeg" });
    expect(JSON.parse(String((doubles.stream.mock.calls[0][1] as RequestInit).body)).preferences).toMatchObject({ session_type: "mcq" });
    expect(onUsage).toHaveBeenCalledWith({ id: "u1", minutes_used: 3, minute_limit: 10 });
    await live.stop();
  });
});

describe("meeting sessions", () => {
  it("sends the other side's statements for a reply in a meeting, but not in an interview", async () => {
    const meeting = await startDesktop();
    meeting.live.setPreferences({ session_type: "meeting" });
    meeting.rec.onresult?.(finalSpeech("We are a bit worried about the total cost")); await vi.advanceTimersByTimeAsync(1500);
    expect(askedQuestions()).toEqual(["We are a bit worried about the total cost"]);
    await meeting.live.stop();

    vi.clearAllMocks(); FakeRecognition.instances = [];
    const interview = await startDesktop();
    interview.live.setPreferences({ session_type: "interview" });
    interview.rec.onresult?.(finalSpeech("We are a bit worried about the total cost")); await vi.advanceTimersByTimeAsync(1500);
    expect(askedQuestions()).toEqual([]);
    await interview.live.stop();
  });
});
