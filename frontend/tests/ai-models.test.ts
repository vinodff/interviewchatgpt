import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { DEFAULT_FALLBACK_MODEL, DEFAULT_MODEL, ProviderRefusedError, attemptTimeout, mainModel, modelAttempts, modelChain, raceModels, reasoningFor, recordModelResult, resetModelHealth, textModels, transcriptionModels } from "../lib/ai-models";

beforeEach(() => { resetModelHealth(); vi.spyOn(console, "error").mockImplementation(() => undefined); });
afterEach(() => { vi.restoreAllMocks(); vi.unstubAllEnvs(); });

describe("configured models", () => {
  it("answers with GPT-6 Luna and keeps a backup for outages", () => {
    vi.stubEnv("OPENAI_MODEL", ""); vi.stubEnv("OPENAI_FALLBACK_MODEL", "");
    expect(DEFAULT_MODEL).toBe("gpt-6-luna");
    expect(mainModel()).toBe("gpt-6-luna");
    expect(textModels()).toEqual(["gpt-6-luna", DEFAULT_FALLBACK_MODEL]);
  });

  it("lets the server choose the model and turn the backup off", () => {
    vi.stubEnv("OPENAI_MODEL", " gpt-6-sol "); vi.stubEnv("OPENAI_FALLBACK_MODEL", "none");
    expect(textModels()).toEqual(["gpt-6-sol"]);
    vi.stubEnv("OPENAI_FALLBACK_MODEL", "gpt-6-sol");
    expect(textModels()).toEqual(["gpt-6-sol"]);
  });

  it("transcribes with dedicated speech models only", () => {
    vi.stubEnv("OPENAI_TRANSCRIPTION_MODEL", "");
    expect(transcriptionModels()).toEqual(["gpt-transcribe", "gpt-4o-mini-transcribe"]);
  });

  it("sets reasoning effort only for models that accept it", () => {
    expect(reasoningFor("gpt-6-luna", "none")).toEqual({ reasoning: { effort: "none" } });
    expect(reasoningFor("gpt-5.6-luna", "low")).toEqual({ reasoning: { effort: "low" } });
    expect(reasoningFor("gpt-4.1", "none")).toEqual({});
  });
});

describe("model chain", () => {
  it("keeps the given order without duplicates", () => {
    expect(modelChain(["gpt-6-luna", "gpt-5.6-luna", "gpt-6-luna"])).toEqual(["gpt-6-luna", "gpt-5.6-luna"]);
  });

  it("tries a model the provider just refused last, then restores it after a minute", () => {
    recordModelResult("answer", "gpt-6-luna", 503, 1_000);
    expect(modelChain(["gpt-6-luna", "gpt-5.6-luna"], 2_000)).toEqual(["gpt-5.6-luna", "gpt-6-luna"]);
    expect(modelChain(["gpt-6-luna", "gpt-5.6-luna"], 61_001)[0]).toBe("gpt-6-luna");
  });

  it.each([404, 429, 500, 502, 503, 504, "timeout"] as const)("treats %s as this model being unavailable", result => {
    recordModelResult("answer", "gpt-6-luna", result, 0);
    expect(modelChain(["gpt-6-luna", "gpt-5.6-luna"], 1).at(-1)).toBe("gpt-6-luna");
  });

  it.each([400, 401, 402, 403])("keeps the order for %s, which is about the request or the account", status => {
    recordModelResult("answer", "gpt-6-luna", status, 0);
    expect(modelChain(["gpt-6-luna", "gpt-5.6-luna"], 1)[0]).toBe("gpt-6-luna");
  });

  it("stops the chain when the provider refuses the account, since every model would fail the same way", () => {
    expect(recordModelResult("answer", "gpt-6-luna", 401, 0)).toBe("stop");
    expect(recordModelResult("answer", "gpt-6-luna", 402, 0)).toBe("stop");
    expect(recordModelResult("answer", "gpt-6-luna", 403, 0)).toBe("stop");
    expect(recordModelResult("answer", "gpt-6-luna", 503, 0)).toBe("next");
    expect(recordModelResult("answer", "gpt-6-luna", 200, 0)).toBe("ok");
  });

  it("demotes a hanging model for less time than one the provider refused", () => {
    recordModelResult("answer", "gpt-6-luna", "timeout", 0);
    expect(modelChain(["gpt-6-luna", "gpt-5.6-luna"], 19_000).at(-1)).toBe("gpt-6-luna");
    expect(modelChain(["gpt-6-luna", "gpt-5.6-luna"], 20_001)[0]).toBe("gpt-6-luna");
  });

  it("restores a model as soon as it answers again", () => {
    recordModelResult("answer", "gpt-6-luna", 503, 0);
    recordModelResult("answer", "gpt-6-luna", 200, 10);
    expect(modelChain(["gpt-6-luna", "gpt-5.6-luna"], 20)[0]).toBe("gpt-6-luna");
  });

  it("logs the model and status of a failure, never the provider's text", () => {
    recordModelResult("transcription", "gpt-transcribe", 503, 0);
    expect(console.error).toHaveBeenCalledWith("[ai] transcription: gpt-transcribe unavailable (503)");
    recordModelResult("transcription", "gpt-transcribe", 200, 0);
    expect(console.error).toHaveBeenCalledOnce();
  });
});

describe("attempt timeout", () => {
  it("gives each model its own limit inside the request's overall budget", () => {
    expect(attemptTimeout(8_000, 30_000, 0)).toBe(8_000);
    expect(attemptTimeout(8_000, 20_000, 14_000)).toBe(6_000);
  });

  it("stops the chain when too little time is left to finish a request", () => {
    expect(attemptTimeout(8_000, 20_000, 19_000)).toBeNull();
    expect(attemptTimeout(8_000, 20_000, 21_000)).toBeNull();
  });
});

describe("model race", () => {
  const far = () => Date.now() + 60_000;
  /** An attempt that answers after `ms` (or fails with null) unless the race cancels it. */
  const timed = (plan: Record<string, { ms: number; value: string | null }>, log: string[]) =>
    (model: string, _timeout: number, signal: AbortSignal, claim: () => boolean) => new Promise<string | null>(resolve => {
      log.push(model);
      const { ms, value } = plan[model] ?? { ms: 0, value: null };
      const timer = setTimeout(() => resolve(value !== null && claim() ? value : null), ms);
      signal.addEventListener("abort", () => { clearTimeout(timer); resolve(null); });
    });

  it("asks only the first model when it answers", async () => {
    const log: string[] = [];
    expect(await raceModels(["a", "b", "c"], { perModelMs: 8_000, deadline: far() }, timed({ a: { ms: 5, value: "A" } }, log))).toBe("A");
    expect(log).toEqual(["a"]);
  });

  it("asks all the others together once the first fails, and the fastest wins", async () => {
    const log: string[] = [];
    const result = await raceModels(["a", "b", "c"], { perModelMs: 8_000, deadline: far() }, timed({ b: { ms: 30, value: "B" }, c: { ms: 5, value: "C" } }, log));
    expect(result).toBe("C"); expect(log).toEqual(["a", "b", "c"]);
  });

  it("starts the backups when the first model is slow, and still lets it win if it answers first", async () => {
    vi.useFakeTimers();
    try {
      const log: string[] = [];
      const pending = raceModels(["a", "b"], { perModelMs: 8_000, deadline: Date.now() + 22_000, hedgeMs: 2_500 }, timed({ a: { ms: 2_600, value: "A" }, b: { ms: 1_000, value: "B" } }, log));
      await vi.advanceTimersByTimeAsync(2_600);
      expect(await pending).toBe("A"); expect(log).toEqual(["a", "b"]);
    } finally { vi.useRealTimers(); }
  });

  it("ends the race at once when the provider refuses the account", async () => {
    const log: string[] = [];
    const refuse = async (model: string) => { log.push(model); throw new ProviderRefusedError(); };
    expect(await raceModels(["a", "b"], { perModelMs: 8_000, deadline: far() }, refuse)).toBeNull();
    expect(log).toEqual(["a"]);
  });

  it("passes on an error from the model that is answering", async () => {
    const boom = new Error("stopped");
    await expect(raceModels(["a"], { perModelMs: 8_000, deadline: far() }, async () => { throw boom; })).rejects.toBe(boom);
  });

  it("retries only the overloaded models in one more round", async () => {
    const log: string[] = [];
    const attempt = async (model: string, _timeout: number, _signal: AbortSignal, claim: () => boolean) => {
      log.push(model);
      if (model === "a" && log.filter(item => item === "a").length === 2) return claim() ? "A" : null;
      recordModelResult("answer", model, model === "b" ? 429 : 503);
      return null;
    };
    expect(await raceModels(["a", "b", "c"], { perModelMs: 8_000, deadline: far() }, attempt)).toBe("A");
    expect(log).toEqual(["a", "b", "c", "a", "c"]);
  });
});

describe("model attempts", () => {
  it("retries only the models that just failed with an overload or a hang", () => {
    const attempts = modelAttempts(["a", "b", "c", "d"], 8_000, Date.now() + 60_000);
    const tried: string[] = [];
    const results: Record<string, number | "timeout"> = { a: 503, b: 429, c: "timeout", d: 400 };
    for (const { model, timeoutMs } of attempts) {
      tried.push(model); expect(timeoutMs).toBe(8_000);
      recordModelResult("answer", model, results[model]);
    }
    expect(tried).toEqual(["a", "b", "c", "d", "a", "c"]);
  });

  it("makes no second pass when the first pass failed for lasting reasons", () => {
    const attempts = modelAttempts(["a", "b"], 8_000, Date.now() + 60_000);
    const tried: string[] = [];
    for (const { model } of attempts) { tried.push(model); recordModelResult("answer", model, 404); }
    expect(tried).toEqual(["a", "b"]);
  });

  it("stops early once the budget is spent", () => {
    vi.useFakeTimers({ now: 0 });
    try {
      const attempts = modelAttempts(["a", "b"], 8_000, 10_000);
      expect(attempts.next().value).toEqual({ model: "a", timeoutMs: 8_000 });
      vi.setSystemTime(8_000);
      expect(attempts.next().value).toEqual({ model: "b", timeoutMs: 2_000 });
      vi.setSystemTime(9_000);
      expect(attempts.next().done).toBe(true);
    } finally { vi.useRealTimers(); }
  });
});
