import { PAID_PLANS } from "./plans";

export type Intro = { background: string; work: string; result: string; goal: string };

export function draftIntro(input: Intro) {
  const lines = [input.background, input.work, input.result, input.goal].map(value => {
    const line = value.trim().replace(/\s+/g, " ");
    if (!line) return "";
    const start = line.charAt(0).toUpperCase() + line.slice(1);
    return /[.!?।]$/.test(start) ? start : start + ".";
  });
  if (lines.some(line => !line)) return "";
  return lines.join(" ");
}

export function speakingTime(text: string, wordsPerMinute: number) {
  const words = text.trim().match(/\S+/g)?.length ?? 0;
  return { words, seconds: Math.ceil(words * 60 / wordsPerMinute) };
}

const plans = Object.values(PAID_PLANS);
type Bundle = { minutes: number; price: number; items: string[] };

// The least expensive way to cover a duration can involve several packs.
// Solve from smaller remaining durations so we also handle unused minutes.
export function packEstimate(calls: number, duration: number, balance: number): Bundle | null {
  if (![calls, duration, balance].every(Number.isSafeInteger)
    || calls < 1 || calls > 20 || duration < 1 || duration > 180 || balance < 0 || balance > 10000) return null;
  const need = Math.max(0, calls * duration - balance);
  const best: Bundle[] = [{ minutes: 0, price: 0, items: [] }];
  for (let remaining = 1; remaining <= need; remaining++) {
    const options = plans.map(plan => {
      const rest = best[Math.max(0, remaining - plan.minutes)];
      return {
        minutes: rest.minutes + plan.minutes,
        price: rest.price + plan.amountInr,
        items: [...rest.items, plan.name],
      };
    });
    best.push(options.sort((a, b) => a.price - b.price || b.minutes - a.minutes)[0]);
  }
  return best[need];
}
