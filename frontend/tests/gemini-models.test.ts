import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { LAST_RESORT_MODELS, attemptTimeout, modelAttempts, modelChain, recordModelResult, resetModelHealth } from "../lib/gemini-models";

beforeEach(() => { resetModelHealth(); vi.spyOn(console, "error").mockImplementation(() => undefined); });
afterEach(() => { vi.restoreAllMocks(); });

describe("Gemini model chain", () => {
  it("ends every chain with the lite models, without duplicates", () => {
    expect(modelChain(["gemini-3.6-flash", "gemini-3.8-flash"])).toEqual(["gemini-3.6-flash", "gemini-3.8-flash", ...LAST_RESORT_MODELS]);
    expect(modelChain(["gemini-3.1-flash-lite", "gemini-3.6-flash"])).toEqual(["gemini-3.1-flash-lite", "gemini-3.6-flash", "gemini-3.5-flash-lite"]);
  });

  it("tries a model the provider just refused last, then restores it after a minute", () => {
    recordModelResult("answer", "gemini-3.6-flash", 503, 1_000);
    expect(modelChain(["gemini-3.6-flash", "gemini-3.8-flash"], 2_000)).toEqual(["gemini-3.8-flash", ...LAST_RESORT_MODELS, "gemini-3.6-flash"]);
    expect(modelChain(["gemini-3.6-flash", "gemini-3.8-flash"], 61_001)[0]).toBe("gemini-3.6-flash");
  });

  it.each([404, 429, 500, 502, 503, 504, "timeout"] as const)("treats %s as this model being unavailable", result => {
    recordModelResult("answer", "gemini-3.6-flash", result, 0);
    expect(modelChain(["gemini-3.6-flash"], 1).at(-1)).toBe("gemini-3.6-flash");
  });

  it.each([400, 401, 402, 403])("keeps the order for %s, which is about the request or the account", status => {
    recordModelResult("answer", "gemini-3.6-flash", status, 0);
    expect(modelChain(["gemini-3.6-flash"], 1)[0]).toBe("gemini-3.6-flash");
  });

  it("stops the chain when the provider refuses the account, since every model would fail the same way", () => {
    expect(recordModelResult("answer", "gemini-3.6-flash", 402, 0)).toBe("stop");
    expect(recordModelResult("answer", "gemini-3.6-flash", 403, 0)).toBe("stop");
    expect(recordModelResult("answer", "gemini-3.6-flash", 503, 0)).toBe("next");
    expect(recordModelResult("answer", "gemini-3.6-flash", 200, 0)).toBe("ok");
  });

  it("demotes a hanging model for less time than one the provider refused", () => {
    recordModelResult("answer", "gemini-3.6-flash", "timeout", 0);
    expect(modelChain(["gemini-3.6-flash"], 19_000).at(-1)).toBe("gemini-3.6-flash");
    expect(modelChain(["gemini-3.6-flash"], 20_001)[0]).toBe("gemini-3.6-flash");
  });

  it("restores a model as soon as it answers again", () => {
    recordModelResult("answer", "gemini-3.6-flash", 503, 0);
    recordModelResult("answer", "gemini-3.6-flash", 200, 10);
    expect(modelChain(["gemini-3.6-flash"], 20)[0]).toBe("gemini-3.6-flash");
  });

  it("logs the model and status of a failure, never the provider's text", () => {
    recordModelResult("transcription", "gemini-3.8-flash", 503, 0);
    expect(console.error).toHaveBeenCalledWith("[gemini] transcription: gemini-3.8-flash unavailable (503)");
    recordModelResult("transcription", "gemini-3.8-flash", 200, 0);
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
