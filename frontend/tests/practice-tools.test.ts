import { describe, expect, it } from "vitest";
import { draftIntro, packEstimate, speakingTime } from "@/lib/practice-tools";

describe("introduction builder", () => {
  const facts = { background: " i study accounting ", work: "I ran  the desk.", result: "We got paid!", goal: "I like audit" };
  it("preserves facts and punctuation without inventing experience", () => {
    expect(draftIntro(facts)).toBe("I study accounting. I ran the desk. We got paid! I like audit.");
    expect(draftIntro({ ...facts, work: " " })).toBe("");
  });
  it("counts words after editing, including Telugu and English", () => {
    expect(speakingTime("నేను test  చేసాను", 120)).toEqual({ words: 3, seconds: 2 });
    expect(speakingTime(" ", 120)).toEqual({ words: 0, seconds: 0 });
  });
});

describe("interview budget", () => {
  it("compares repeated packs, exact fits and overages", () => {
    expect(packEstimate(1, 40, 0)).toMatchObject({ price: 398, minutes: 40 });
    expect(packEstimate(2, 45, 0)).toMatchObject({ price: 897, minutes: 100 });
    expect(packEstimate(3, 45, 0)).toMatchObject({ price: 999, minutes: 150 });
    expect(packEstimate(2, 60, 0)).toMatchObject({ price: 998, minutes: 120 });
    expect(packEstimate(1, 25, 5)).toMatchObject({ price: 199, minutes: 20 });
    expect(packEstimate(1, 5, 6)).toEqual({ price: 0, minutes: 0, items: [] });
  });
  it("rejects invalid and unbounded inputs", () => {
    for (const n of [0, 1.2, -1, Infinity, 200, NaN]) expect(packEstimate(n, 45, 0)).toBeNull();
    expect(packEstimate(3, 181, 0)).toBeNull();
    expect(packEstimate(3, 90, -1)).toBeNull();
  });
});
