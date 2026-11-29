import { describe, expect, it } from "vitest";
import { answerChunks, buildDemoScript, clipDrift, clipSpeaker, demoClipSeconds, demoEndNotice, demoLevel, demoRefine, demoReply, demoRoundMs, matchDemoAnswer, DEMO_TIMING } from "@/lib/desktop-demo";
import { DEMO_ANSWERS, DEMO_CLIP, DEMO_FALLBACK_ANSWER, DEMO_LINES } from "@/lib/desktop-demo-script";
import { meterPosition } from "@/lib/desktop-audio";

describe("buildDemoScript", () => {
  const steps = buildDemoScript();

  it("starts listening before anyone speaks, and keeps every step in time order", () => {
    expect(steps[0]).toEqual({ at: DEMO_TIMING.startup, type: "listening" });
    for (let index = 1; index < steps.length; index++) expect(steps[index].at).toBeGreaterThanOrEqual(steps[index - 1].at);
  });

  it("grows each line word by word and ends it with the full text marked final", () => {
    DEMO_LINES.forEach((line, index) => {
      const speech = steps.filter(step => step.type === "speech" && step.line === index);
      expect(speech.length).toBe(line.text.split(/\s+/).length);
      const last = speech[speech.length - 1];
      expect(last).toMatchObject({ text: line.text, final: true, role: line.role });
      expect(speech.slice(0, -1).every(step => step.type === "speech" && !step.final && line.text.startsWith(step.text))).toBe(true);
    });
  });

  it("asks each question after its line is finished, and only for lines that ask one", () => {
    const asks = steps.filter(step => step.type === "ask");
    expect(asks.map(step => step.type === "ask" && step.answer)).toEqual(DEMO_LINES.filter(line => line.asks !== undefined).map(line => line.asks));
    for (const ask of asks) {
      if (ask.type !== "ask") continue;
      expect(DEMO_LINES[ask.line].asks).toBe(ask.answer);
      const end = steps.find(step => step.type === "speech" && step.line === ask.line && step.final);
      expect(ask.at).toBe((end?.at ?? 0) + DEMO_TIMING.askDelay);
    }
  });

  it("points every scripted question at a prepared answer", () => {
    for (const line of DEMO_LINES) if (line.asks !== undefined) expect(DEMO_ANSWERS[line.asks]).toBeDefined();
  });

  it("spreads a timed line's words over its duration, ending on the last word", () => {
    const steps = buildDemoScript([{ role: "interviewer", text: "one two three", pauseBefore: 100, durationMs: 1000 }]).filter(step => step.type === "speech");
    expect(steps.map(step => step.at)).toEqual([433, 767, 1100].map(at => DEMO_TIMING.startup + at));
  });

  it("keeps untimed lines at one word per wordMs", () => {
    const steps = buildDemoScript([{ role: "user", text: "a b", pauseBefore: 0 }]);
    expect(steps.filter(step => step.type === "speech").map(step => step.at)).toEqual([1, 2].map(count => DEMO_TIMING.startup + count * DEMO_TIMING.wordMs));
  });
});

describe("the call clip and the script", () => {
  const steps = buildDemoScript();

  it("plays every line while that person is talking in the clip", () => {
    DEMO_LINES.forEach((line, index) => {
      const speech = steps.filter(step => step.type === "speech" && step.line === index);
      const end = speech[speech.length - 1].at;
      const window = line.role === "interviewer" ? DEMO_CLIP.interviewer : DEMO_CLIP.candidate;
      expect(demoClipSeconds(end - (line.durationMs ?? 0))).toBe(window.from / 1000);
      expect(demoClipSeconds(end)).toBe(window.to / 1000);
      expect(speech.every(step => clipSpeaker(demoClipSeconds(step.at - 1)) === line.role)).toBe(true);
    });
  });

  it("asks one question per loop of the clip, so the conversation can repeat in step", () => {
    expect(demoRoundMs(steps) % DEMO_CLIP.loopMs).toBe(0);
    expect(demoRoundMs(steps) / DEMO_CLIP.loopMs).toBe(DEMO_LINES.filter(line => line.asks !== undefined).length);
  });

  it("wraps the clip position around the loop, before and after the first line", () => {
    expect(demoClipSeconds(0)).toBeCloseTo((DEMO_CLIP.loopMs - DEMO_TIMING.startup - DEMO_LINES[0].pauseBefore + DEMO_CLIP.interviewer.from) / 1000);
    expect(demoClipSeconds(DEMO_TIMING.startup + DEMO_LINES[0].pauseBefore + 3 * DEMO_CLIP.loopMs)).toBe(DEMO_CLIP.interviewer.from / 1000);
  });

  it("says who is talking at a point in the clip", () => {
    expect(clipSpeaker(0.05)).toBeNull();
    expect(clipSpeaker(DEMO_CLIP.interviewer.from / 1000)).toBe("interviewer");
    expect(clipSpeaker(DEMO_CLIP.interviewer.to / 1000)).toBeNull();
    expect(clipSpeaker(7)).toBe("user");
    expect(clipSpeaker(9.9)).toBeNull();
  });

  it("measures drift the short way around the loop", () => {
    expect(clipDrift(9.9, 0.1, 10)).toBeCloseTo(-0.2);
    expect(clipDrift(0.1, 9.9, 10)).toBeCloseTo(0.2);
    expect(clipDrift(3, 2, 10)).toBeCloseTo(1);
    expect(clipDrift(2, 3, 10)).toBeCloseTo(-1);
    expect(clipDrift(4, 1, 0)).toBe(3);
  });
});

describe("answerChunks", () => {
  it("rebuilds every prepared answer exactly, code fences and blank lines included", () => {
    for (const { answer, followups } of DEMO_ANSWERS) {
      expect(answerChunks(answer).join("")).toBe(answer);
      for (const text of Object.values(followups)) expect(answerChunks(text, 2).join("")).toBe(text);
    }
  });

  it("groups words into pieces of the requested size", () => {
    expect(answerChunks("one two three four five", 2)).toEqual(["one two ", "three four ", "five"]);
    expect(answerChunks("solo", 0)).toEqual(["solo"]);
    expect(answerChunks("")).toEqual([]);
  });
});

const indexOf = (question: string) => {
  const index = DEMO_ANSWERS.findIndex(answer => answer.question === question);
  if (index < 0) throw new Error(`No prepared answer for: ${question}`);
  return index;
};

describe("matchDemoAnswer", () => {
  it("finds the prepared answer from a typed or heard question", () => {
    expect(matchDemoAnswer("Can you tell me about yourself?")).toBe(indexOf("Tell me about yourself."));
    expect(matchDemoAnswer("what is python")).toBe(indexOf("What is Python?"));
    expect(matchDemoAnswer("Reverse a string in Python")).toBe(indexOf("Write a function to reverse a string."));
    expect(matchDemoAnswer("What’s your biggest WEAKNESS")).toBe(indexOf("What's your biggest weakness?"));
    expect(matchDemoAnswer("How do you handle timeouts from another service?")).toBe(indexOf("How would you make an API more reliable when a downstream service keeps timing out?"));
    expect(matchDemoAnswer("Tell me about a project you're proud of")).toBe(indexOf("Tell me about a project you're really proud of."));
    expect(matchDemoAnswer("What are your strengths?")).toBe(indexOf("What's your greatest strength?"));
    expect(matchDemoAnswer("Describe a difficult situation you faced")).toBe(indexOf("Tell me about a challenge you faced at work."));
    expect(matchDemoAnswer("Where do you see yourself in 5 years?")).toBe(indexOf("Where do you see yourself in five years?"));
    expect(matchDemoAnswer("Why should we hire you?")).toBe(indexOf("Why should we hire you?"));
    expect(matchDemoAnswer("Why are you leaving your current job?")).toBe(indexOf("Why are you leaving your current job?"));
    expect(matchDemoAnswer("Do you have any questions for us?")).toBe(indexOf("Do you have any questions for us?"));
  });

  it("scripts the questions nearly every candidate is asked", () => {
    const asked = DEMO_LINES.flatMap(line => line.asks === undefined ? [] : [DEMO_ANSWERS[line.asks].question]);
    expect(asked).toEqual(["Tell me about yourself.", "What's your greatest strength?", "Tell me about a challenge you faced at work.", "Where do you see yourself in five years?", "Why should we hire you?"]);
  });

  it("recognises every scripted question line as the answer it asks for", () => {
    for (const line of DEMO_LINES) if (line.asks !== undefined) expect(matchDemoAnswer(line.text)).toBe(line.asks);
  });

  it("prefers the answer with the most matching keywords, and returns null for anything else", () => {
    expect(matchDemoAnswer("difference between a list and a tuple in Python")).toBe(indexOf("What's the difference between a list and a tuple?"));
    expect(matchDemoAnswer("What is your favourite colour?")).toBeNull();
    expect(matchDemoAnswer("")).toBeNull();
  });

  it("treats keywords as text, not as patterns", () => {
    const answers = [{ question: "q", answer: "a", keywords: ["c++"], followups: { shorter: "", detail: "", example: "" } }];
    expect(matchDemoAnswer("Do you know C++?", answers)).toBe(0);
    expect(matchDemoAnswer("I write ccc code", answers)).toBeNull();
  });
});

describe("demoReply and demoRefine", () => {
  it("answers a known question with its prepared answer, and anything else honestly", () => {
    const yourself = DEMO_ANSWERS[indexOf("Tell me about yourself.")];
    expect(demoReply("tell me about yourself")).toEqual({ question: yourself.question, answer: yourself.answer });
    expect(demoReply("  What is your favourite colour?  ")).toEqual({ question: "What is your favourite colour?", answer: DEMO_FALLBACK_ANSWER });
  });

  it("labels a follow-up and never stacks labels on repeated follow-ups", () => {
    const shorter = demoRefine("shorter", DEMO_ANSWERS[0].question);
    expect(shorter).toEqual({ question: `Shorter: ${DEMO_ANSWERS[0].question}`, answer: DEMO_ANSWERS[0].followups.shorter });
    expect(demoRefine("example", shorter.question)).toEqual({ question: `Example: ${DEMO_ANSWERS[0].question}`, answer: DEMO_ANSWERS[0].followups.example });
    expect(demoRefine("detail", "Something unscripted").answer).toBe(DEMO_FALLBACK_ANSWER);
  });
});

describe("demoEndNotice", () => {
  it("counts answers without claiming the preview saved anything", () => {
    expect(demoEndNotice({ answers: 1, seconds: 30 })).toBe("Preview ended · 1 answer. In the desktop app, every session is saved to Past Sessions.");
    expect(demoEndNotice({ answers: 0, seconds: 5 })).toMatch(/^Preview ended · 0 answers\./);
  });
});

describe("demoLevel", () => {
  it("moves the meter while someone speaks and keeps it low in silence", () => {
    expect(meterPosition(demoLevel(true, () => 0))).toBeGreaterThan(0.6);
    expect(meterPosition(demoLevel(true, () => 1))).toBeLessThanOrEqual(1);
    expect(meterPosition(demoLevel(false, () => 1))).toBeLessThan(0.25);
  });
});
