import { describe, expect, it } from "vitest";
import {
  MAX_VIOLATIONS,
  PRACTICE_QUESTIONS,
  REJOIN_MS,
  applySignal,
  describeViolation,
  formatClock,
  formatDuration,
  isPresent,
  proctorReport,
  scoreAnswers,
  startProctor,
  type ProctorSignal,
  type ProctorState,
} from "@/lib/practice-test";

const fresh = (requireFullscreen = true): ProctorState =>
  startProctor({ focused: true, visible: true, fullscreen: requireFullscreen, requireFullscreen });

/** Apply [signal, at] pairs in order. */
const run = (state: ProctorState, steps: [ProctorSignal, number][]) => steps.reduce((s, [signal, at]) => applySignal(s, signal, at), state);

describe("proctor signals", () => {
  it("starts present with no warnings", () => {
    const state = fresh();
    expect(isPresent(state)).toBe(true);
    expect(state.violations).toEqual([]);
  });

  it("window blur starts a warning and focus ends it", () => {
    const state = run(fresh(), [["blur", 1000], ["focus", 4000]]);
    expect(state.violations).toEqual([{ kinds: ["left-window"], at: 1000, returnedAt: 4000 }]);
    expect(state.log.map(entry => entry.started)).toEqual([1, null]);
    expect(isPresent(state)).toBe(true);
  });

  it("counts a tab switch (blur + hidden, then visible + focus) once", () => {
    const state = run(fresh(), [["blur", 1000], ["hidden", 1005], ["visible", 9000], ["focus", 9002]]);
    expect(state.violations).toEqual([{ kinds: ["left-window", "tab-hidden"], at: 1000, returnedAt: 9002 }]);
  });

  it("counts a tab switch once whichever signal arrives first", () => {
    const state = run(fresh(), [["hidden", 1000], ["blur", 1001], ["focus", 5000], ["visible", 5001]]);
    expect(state.violations).toEqual([{ kinds: ["tab-hidden", "left-window"], at: 1000, returnedAt: 5001 }]);
  });

  it("stays away until both focus and visibility are back", () => {
    const state = run(fresh(), [["blur", 1000], ["hidden", 1001], ["focus", 2000]]);
    expect(state.violations[0].returnedAt).toBeNull();
    expect(isPresent(state)).toBe(false);
  });

  it("leaving fullscreen is a warning until fullscreen is back", () => {
    const left = run(fresh(), [["fullscreen-exit", 3000]]);
    expect(left.violations).toEqual([{ kinds: ["exited-fullscreen"], at: 3000, returnedAt: null }]);
    expect(run(left, [["fullscreen-enter", 7000]]).violations[0].returnedAt).toBe(7000);
  });

  it("leaving the window while out of fullscreen joins the same warning", () => {
    const state = run(fresh(), [["fullscreen-exit", 1000], ["blur", 1500], ["focus", 3000]]);
    expect(state.violations).toHaveLength(1);
    expect(state.violations[0].kinds).toEqual(["exited-fullscreen", "left-window"]);
    expect(state.violations[0].returnedAt).toBeNull();
    expect(run(state, [["fullscreen-enter", 4000]]).violations[0].returnedAt).toBe(4000);
  });

  it("a focus bounce right after coming back continues the same warning", () => {
    // Seen in Chrome when a popup window closes: focus, blur, focus within a few milliseconds.
    const state = run(fresh(), [["blur", 1000], ["focus", 3000], ["blur", 3004], ["focus", 3010]]);
    expect(state.violations).toEqual([{ kinds: ["left-window"], at: 1000, returnedAt: 3010 }]);
  });

  it("leaving again after the rejoin window is a new warning", () => {
    const state = run(fresh(), [["blur", 1000], ["focus", 3000], ["hidden", 3000 + REJOIN_MS + 1]]);
    expect(state.violations).toHaveLength(2);
    expect(state.violations[1]).toEqual({ kinds: ["tab-hidden"], at: 3000 + REJOIN_MS + 1, returnedAt: null });
  });

  it("does not check fullscreen where the browser has no Fullscreen API", () => {
    const state = run(fresh(false), [["fullscreen-exit", 1000]]);
    expect(state.violations).toEqual([]);
    expect(isPresent(state)).toBe(true);
  });

  it("repeated blur while away is not a new warning", () => {
    const state = run(fresh(), [["blur", 1000], ["blur", 1200], ["blur", 1400]]);
    expect(state.violations).toHaveLength(1);
    expect(state.log).toHaveLength(1);
  });

  it("ignores a signal that changes nothing, such as the fullscreenchange after Start", () => {
    const state = fresh();
    expect(applySignal(state, "fullscreen-enter", 10)).toBe(state);
    expect(applySignal(state, "focus", 10)).toBe(state);
  });

  it("each separate absence is its own warning", () => {
    const state = run(fresh(), [
      ["blur", 1000], ["focus", 2000],
      ["hidden", 10_000], ["blur", 10_001], ["visible", 14_000], ["focus", 14_001],
      ["fullscreen-exit", 20_000],
    ]);
    expect(state.violations).toHaveLength(MAX_VIOLATIONS);
    expect(state.log.filter(entry => entry.started !== null).map(entry => entry.started)).toEqual([1, 2, 3]);
  });
});

describe("proctor report", () => {
  it("counts each kind of absence and the time away", () => {
    const state = run(fresh(), [
      ["blur", 1000], ["focus", 3000],
      ["blur", 10_000], ["hidden", 10_001], ["visible", 15_000], ["focus", 15_001],
      ["fullscreen-exit", 20_000],
    ]);
    expect(proctorReport(state, 26_000)).toEqual({ violations: 3, tabSwitches: 1, windowLeaves: 1, fullscreenExits: 1, awayMs: 2000 + 5001 + 6000 });
  });

  it("reports nothing for a clean attempt", () => {
    expect(proctorReport(fresh(), 60_000)).toEqual({ violations: 0, tabSwitches: 0, windowLeaves: 0, fullscreenExits: 0, awayMs: 0 });
  });
});

describe("labels and scoring", () => {
  it("describes a tab switch without also saying the window was left", () => {
    expect(describeViolation(["left-window", "tab-hidden"])).toBe("Switched to another tab or minimized the browser");
    expect(describeViolation(["exited-fullscreen", "left-window"])).toBe("Exited fullscreen, then left the exam window (another app or window took focus)");
  });

  it("scores answers against the key", () => {
    const answers = PRACTICE_QUESTIONS.map((question, index) => (index < 3 ? question.answer : index === 3 ? (question.answer + 1) % 4 : null));
    expect(scoreAnswers(PRACTICE_QUESTIONS, answers)).toEqual({ correct: 3, attempted: 4, total: PRACTICE_QUESTIONS.length });
  });

  it("formats clocks and durations", () => {
    expect(formatClock(0)).toBe("00:00");
    expect(formatClock(61_900)).toBe("01:01");
    expect(formatClock(59_001, "up")).toBe("01:00");
    expect(formatClock(-5)).toBe("00:00");
    expect(formatDuration(4_400)).toBe("4s");
    expect(formatDuration(240)).toBe("under 1s");
    expect(formatDuration(0)).toBe("0s");
    expect(formatDuration(125_000)).toBe("2m 05s");
  });

  it("has a well-formed question bank", () => {
    expect(new Set(PRACTICE_QUESTIONS.map(question => question.id)).size).toBe(PRACTICE_QUESTIONS.length);
    for (const question of PRACTICE_QUESTIONS) {
      expect(question.options).toHaveLength(4);
      expect(new Set(question.options).size).toBe(4);
      expect(question.answer).toBeGreaterThanOrEqual(0);
      expect(question.answer).toBeLessThan(question.options.length);
    }
  });
});
