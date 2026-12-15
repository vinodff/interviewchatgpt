import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const doubles = vi.hoisted(() => ({ api: vi.fn(), stream: vi.fn() }));
vi.mock("../lib/api", async importOriginal => ({ ...await importOriginal<typeof import("../lib/api")>(), api: doubles.api, streamApi: doubles.stream }));
vi.mock("../lib/capture", () => ({ AudioCapture: class { ready = Promise.resolve(); stop() { /* stopped */ } } }));
import { LiveController, type ScreenRepo } from "../lib/live-controller";
import { forgetKnowledge } from "../lib/knowledge-cache";

class FakeRecognition {
  continuous = false; interimResults = false; lang = "";
  onresult: ((event: unknown) => void) | null = null;
  onerror: ((event: { error?: string }) => void) | null = null;
  onend: (() => void) | null = null;
  start() { /* listening */ }
  stop() { /* stopped */ }
}
const memoryStorage = () => { const store = new Map<string, string>(); return { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => { store.set(k, String(v)); }, removeItem: (k: string) => { store.delete(k); }, clear: () => store.clear() }; };
type Emit = (value: unknown) => void;
const analyzeBodies = () => doubles.stream.mock.calls.filter(([path]) => path === "/live/analyze").map(([, options]) => JSON.parse(String((options as RequestInit).body)));
const answer = "**Problem:** users is undefined.\n**Where:** src/components/UserCard.tsx, line 42.";
const firstLook = { type: "think", question: "TypeError in UserCard.tsx", kind: "debug", search_terms: ["src/components/UserCard.tsx:42", "UserCard"], project_notes: "Next.js shop. Bug: users undefined." };
const repoCode = [{ path: "src/components/UserCard.tsx", start: 22, end: 72, text: "42|   return users.map(user => user.name);" }];

beforeEach(() => {
  forgetKnowledge();
  vi.useFakeTimers(); vi.clearAllMocks(); doubles.stream.mockReset();
  vi.stubEnv("NEXT_PUBLIC_WORKSPACE_MODE", "browser");
  vi.stubGlobal("window", { location: { protocol: "http:", host: "localhost:3001", hostname: "localhost" }, localStorage: memoryStorage(), SpeechRecognition: FakeRecognition });
  doubles.api.mockResolvedValue(undefined);
});
afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); vi.unstubAllEnvs(); });

async function start(screenRepo?: ScreenRepo) {
  const notify = vi.fn();
  const live = new LiveController(notify, vi.fn());
  await live.start("microphone", "Desktop", true, { keepListeningInBackground: true, ...(screenRepo ? { screenRepo } : {}) });
  return { live, notify };
}

describe("Think mode from a screenshot", () => {
  it("asks again with the repository's code when the first look wants Think mode, and keeps the project notes", async () => {
    const code = vi.fn(() => repoCode);
    const { live, notify } = await start({ map: "Repository: shop\nFiles by folder:\nsrc/components/ UserCard.tsx", code });
    doubles.stream
      .mockImplementationOnce(async (_path: string, _options: RequestInit, emit: Emit) => { emit(firstLook); })
      .mockImplementationOnce(async (_path: string, _options: RequestInit, emit: Emit) => {
        emit({ type: "preview", question: "TypeError in UserCard.tsx", answer: "**Problem:**" });
        emit({ type: "complete", question: "TypeError in UserCard.tsx", answer, kind: "debug", thought: true, project_notes: "Next.js shop. Fixed: default users to []." });
      })
      .mockImplementationOnce(async (_path: string, _options: RequestInit, emit: Emit) => { emit({ type: "complete", question: "Next error", answer: "Fix it." }); });
    await live.analyzeImage({ image: "AAAA", mime: "image/jpeg" });

    const [first, second] = analyzeBodies();
    expect(first).toMatchObject({ image: "AAAA", repo_map: "Repository: shop\nFiles by folder:\nsrc/components/ UserCard.tsx" });
    expect(first).not.toHaveProperty("think");
    expect(first).not.toHaveProperty("project_notes");
    expect(code).toHaveBeenCalledWith(["src/components/UserCard.tsx:42", "UserCard"], "TypeError in UserCard.tsx");
    expect(second).toMatchObject({ image: "AAAA", think: { question: "TypeError in UserCard.tsx", kind: "debug" }, repo_code: repoCode, project_notes: "Next.js shop. Bug: users undefined." });
    // The card shows the question at once, marked as Think mode, then the answer as a bug.
    expect(notify).toHaveBeenCalledWith(expect.objectContaining({ type: "question", question: "TypeError in UserCard.tsx", thinking: true, screen_kind: "debug" }));
    expect(notify).toHaveBeenCalledWith(expect.objectContaining({ type: "local", detail: "Thinking it through: tracing the bug…" }));
    expect(notify).toHaveBeenCalledWith(expect.objectContaining({ type: "answer_complete", answer, screen_kind: "debug" }));

    // The next screenshot carries what this one learned.
    await live.analyzeImage({ image: "BBBB", mime: "image/jpeg" });
    expect(analyzeBodies()[2]).toMatchObject({ image: "BBBB", project_notes: "Next.js shop. Fixed: default users to []." });
    await live.stop();
  });

  it("waits longer for Think mode than for a first look, then says it took too long", async () => {
    const { live, notify } = await start();
    doubles.stream
      .mockImplementationOnce(async (_path: string, _options: RequestInit, emit: Emit) => { emit(firstLook); })
      .mockImplementationOnce((_path: string, options: RequestInit) => new Promise((_, reject) => options.signal?.addEventListener("abort", () => reject(new DOMException("Aborted", "AbortError")))));
    const pending = live.analyzeImage({ image: "AAAA", mime: "image/jpeg" });
    await vi.advanceTimersByTimeAsync(100_000);
    expect(notify).not.toHaveBeenCalledWith(expect.objectContaining({ error: expect.stringContaining("too long") }));
    await vi.advanceTimersByTimeAsync(41_000);
    await pending;
    expect(notify).toHaveBeenCalledWith(expect.objectContaining({ type: "local", error: "Think mode took too long. Try again, or add a screenshot of the exact error." }));
    expect(notify).toHaveBeenCalledWith(expect.objectContaining({ type: "answer_cancelled" }));
    await live.stop();
  });

  it("thinks from the screens alone without an opened repository, or when finding code fails", async () => {
    for (const screenRepo of [undefined, { map: "Repository: shop", code: () => { throw new Error("index gone"); } }]) {
      doubles.stream.mockReset();
      const { live } = await start(screenRepo);
      doubles.stream
        .mockImplementationOnce(async (_path: string, _options: RequestInit, emit: Emit) => { emit(firstLook); })
        .mockImplementationOnce(async (_path: string, _options: RequestInit, emit: Emit) => { emit({ type: "complete", question: "TypeError in UserCard.tsx", answer, kind: "debug", thought: true }); });
      await live.analyzeImage({ image: "AAAA", mime: "image/jpeg" });
      const second = analyzeBodies()[1];
      expect(second).toMatchObject({ think: { kind: "debug" } });
      expect(second).not.toHaveProperty("repo_code");
      await live.stop();
    }
  });
});
