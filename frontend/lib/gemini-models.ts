/**
 * Model order and health for every Gemini call: answers, transcription and screen reads.
 *
 * Google sometimes refuses the flash models for minutes at a time ("high demand", HTTP 503) or lets
 * their requests hang, while the lite models keep answering. Every chain therefore ends with the lite
 * models, and a model that just failed is tried last for a while so the next request does not wait
 * on it again. The state lives per server instance; a warm instance serves many requests in a row.
 */

/** Weaker than flash, but often still served when the flash models are overloaded. */
export const LAST_RESORT_MODELS = ["gemini-3.1-flash-lite", "gemini-3.5-flash-lite"] as const;
const COOLDOWN_MS = 60_000;
/** A hang is weaker evidence than a refusal (one slow first token can cause it), so it demotes a model for less time. */
const HANG_COOLDOWN_MS = 20_000;
/** With less time than this left, a request cannot finish, so the chain stops instead. */
const MIN_ATTEMPT_MS = 1_500;
const MAX_PASSES = 2;
/** Overload spikes that often clear within seconds: worth a second pass. */
const TRANSIENT = new Set([500, 502, 503, 504]);
/** This model is missing or out of quota: try other models, but not this one again in the same request. */
const MODEL_UNAVAILABLE = new Set([404, 429]);
/** The key or account is refused, so every model will fail the same way. */
const ACCOUNT_REFUSED = new Set([401, 402, 403]);

type Health = { until: number; transient: boolean };
const health = new Map<string, Health>();

/** "stop" means no other model can succeed either; "next" means try the next model. */
export type ModelVerdict = "ok" | "next" | "stop";

/** The preferred models, then the lite models; models that failed recently go to the end. */
export function modelChain(preferred: readonly string[], now = Date.now()): string[] {
  const models = [...new Set([...preferred, ...LAST_RESORT_MODELS])];
  const available = (model: string) => (health.get(model)?.until ?? 0) <= now;
  return [...models.filter(available), ...models.filter(model => !available(model))];
}

/** Records how a model responded and logs failures by status only, never the provider's text. */
export function recordModelResult(task: string, model: string, result: number | "timeout", now = Date.now()): ModelVerdict {
  if (result !== "timeout" && result >= 200 && result < 300) { health.delete(model); return "ok"; }
  if (result !== "timeout" && ACCOUNT_REFUSED.has(result)) {
    console.error(`[gemini] ${task}: ${model} refused the account (${result})`);
    return "stop";
  }
  const transient = result === "timeout" || TRANSIENT.has(result);
  if (transient || MODEL_UNAVAILABLE.has(result)) {
    health.set(model, { until: now + (result === "timeout" ? HANG_COOLDOWN_MS : COOLDOWN_MS), transient });
    console.error(`[gemini] ${task}: ${model} unavailable (${result})`);
  } else console.error(`[gemini] ${task}: ${model} rejected the request (${result})`);
  return "next";
}

/** How long the next model may take: its own limit, cut to what is left of the overall budget. Null means stop. */
export function attemptTimeout(perModelMs: number, deadline: number, now = Date.now()): number | null {
  const remaining = Math.min(perModelMs, deadline - now);
  return remaining >= MIN_ATTEMPT_MS ? remaining : null;
}

/**
 * Each model in turn while the budget lasts, then a second pass over only the models that just
 * failed with an overload or a hang. Those spikes often clear within seconds; other failures do not.
 */
export function* modelAttempts(models: readonly string[], perModelMs: number, deadline: number): Generator<{ model: string; timeoutMs: number }> {
  for (let pass = 0; pass < MAX_PASSES; pass++) {
    for (const model of models) {
      if (pass > 0 && !failedTransiently(model)) continue;
      const timeoutMs = attemptTimeout(perModelMs, deadline);
      if (timeoutMs === null) return;
      yield { model, timeoutMs };
    }
  }
}

/** Ends a race at once: the provider refused the account, so no other model can answer either. */
export class ProviderRefusedError extends Error {
  constructor() { super("The AI provider refused this account."); this.name = "ProviderRefusedError"; }
}

/**
 * One model attempt in a race. It must call claim() before it shows or returns anything, and give up
 * (return null) when claim() is false because another model already won. Other errors it throws end the race.
 */
export type RaceAttempt<T> = (model: string, timeoutMs: number, signal: AbortSignal, claim: () => boolean) => Promise<T | null>;

/**
 * Asks the first model alone, exactly as a single call would, so a healthy provider gives the same model
 * and the same speed. If that model fails, or has shown nothing after hedgeMs, every other model is
 * asked at once and the first to produce output wins; the others are cancelled. One more round retries
 * the models that failed with an overload or a hang, while the budget lasts.
 */
export function raceModels<T>(
  models: readonly string[],
  options: { perModelMs: number; deadline: number; hedgeMs?: number; signal?: AbortSignal },
  attempt: RaceAttempt<T>,
): Promise<T | null> {
  return new Promise<T | null>((resolve, reject) => {
    const running = new Map<number, AbortController>();
    let winner: number | null = null;
    let settled = false;
    let nextId = 0;
    // 0: first model alone; 1: all the others too; 2: retry of the overloaded ones; 3: nothing left.
    let stage = 0;
    let hedgeTimer: ReturnType<typeof setTimeout> | undefined;

    const end = (value: T | null, error?: unknown) => {
      if (settled) return;
      settled = true; clearTimeout(hedgeTimer);
      for (const controller of running.values()) controller.abort();
      if (error !== undefined) reject(error); else resolve(value);
    };
    const advance = () => {
      while (stage < 3) {
        stage++;
        const batch = stage === 1 ? models.slice(1) : stage === 2 ? models.filter(model => failedTransiently(model)) : [];
        if (batch.map(launch).some(Boolean)) return;
      }
      end(null);
    };
    const settle = (id: number, result: T | null, error?: unknown) => {
      running.delete(id);
      if (settled) return;
      if (error instanceof ProviderRefusedError) { end(null); return; }
      const mine = winner === null || winner === id;
      // A loser's error after another model won no longer matters.
      if (error !== undefined) { if (mine) end(null, error); return; }
      if (winner === id || (result !== null && mine)) { end(result); return; }
      if (winner === null && !running.size) advance();
    };
    function launch(model: string): boolean {
      if (settled || options.signal?.aborted) return false;
      const timeoutMs = attemptTimeout(options.perModelMs, options.deadline);
      if (timeoutMs === null) return false;
      const id = nextId++;
      const controller = new AbortController();
      running.set(id, controller);
      const claim = () => {
        if (settled) return false;
        if (winner === null) {
          winner = id; clearTimeout(hedgeTimer);
          for (const [other, loser] of running) if (other !== id) loser.abort();
        }
        return winner === id;
      };
      const signal = options.signal ? AbortSignal.any([options.signal, controller.signal]) : controller.signal;
      attempt(model, timeoutMs, signal, claim).then(result => settle(id, result), error => settle(id, null, error ?? new Error("Model attempt failed")));
      return true;
    }

    if (options.hedgeMs !== undefined) hedgeTimer = setTimeout(() => {
      if (stage === 0 && winner === null && !settled) { stage = 1; models.slice(1).forEach(launch); }
    }, options.hedgeMs);
    if (!launch(models[0])) advance();
  });
}

function failedTransiently(model: string, now = Date.now()): boolean {
  const state = health.get(model);
  return Boolean(state?.transient && state.until > now);
}

/** The thinking setting each model family accepts; other models keep their default. */
export function thinkingFor(model: string): { thinkingConfig?: { thinkingLevel: "low" | "minimal" } } {
  if (/^gemini-3\.8/.test(model)) return { thinkingConfig: { thinkingLevel: "low" } };
  if (/^gemini-3\.[56]/.test(model)) return { thinkingConfig: { thinkingLevel: "minimal" } };
  return {};
}

/** Clears the remembered failures. Used by tests. */
export function resetModelHealth(): void {
  health.clear();
}
