import { describe, expect, it } from "vitest";
import { formatAnswer, formattedAnswerWords } from "@/lib/answer-format";
import { answerChunks, buildDemoScript, clipSpeaker, demoClipSeconds, demoRoundMs } from "@/lib/desktop-demo";
import { DEMO_CLIP } from "@/lib/desktop-demo-script";
import { MOBILE_ANSWERS, MOBILE_LINES } from "@/lib/mobile-demo-script";

describe("the phone preview's script", () => {
  const steps = buildDemoScript(MOBILE_LINES);

  it("alternates a spoken answer with a Python code answer", () => {
    MOBILE_ANSWERS.forEach((answer, index) => {
      const code = formatAnswer(answer.answer).filter(segment => segment.kind === "code");
      if (index % 2 === 0) expect(code).toEqual([]);
      else expect(code.map(segment => segment.language)).toEqual(["python"]);
    });
    expect(MOBILE_LINES.flatMap(line => line.asks === undefined ? [] : [line.asks])).toEqual(MOBILE_ANSWERS.map((_, index) => index));
  });

  it("answers in under a second, as the card's (Instant) label says", () => {
    for (const answer of MOBILE_ANSWERS) {
      expect(answer.latencyMs).toBeGreaterThan(0);
      expect(answer.latencyMs).toBeLessThan(1000);
      expect(answer.keywords.length).toBeGreaterThan(0);
    }
  });

  it("has the candidate read each answer aloud, so the reading guide can follow", () => {
    MOBILE_LINES.forEach((line, index) => {
      if (line.role !== "user") return;
      const asked = MOBILE_LINES[index - 1]?.asks;
      expect(asked).toBeDefined();
      const answer = MOBILE_ANSWERS[asked ?? 0].answer;
      expect(answer.startsWith(line.text)).toBe(true);
      expect(formattedAnswerWords(answer, formatAnswer(answer)).length).toBeGreaterThan(10);
    });
  });

  it("plays every line while that person is talking in the laptop's call clip", () => {
    MOBILE_LINES.forEach((line, index) => {
      const speech = steps.filter(step => step.type === "speech" && step.line === index);
      const end = speech[speech.length - 1].at;
      const window = line.role === "interviewer" ? DEMO_CLIP.interviewer : DEMO_CLIP.candidate;
      expect(demoClipSeconds(end - (line.durationMs ?? 0), MOBILE_LINES)).toBe(window.from / 1000);
      expect(demoClipSeconds(end, MOBILE_LINES)).toBe(window.to / 1000);
      expect(speech.every(step => clipSpeaker(demoClipSeconds(step.at - 1, MOBILE_LINES)) === line.role)).toBe(true);
    });
    expect(demoRoundMs(steps) % DEMO_CLIP.loopMs).toBe(0);
  });

  it("streams every answer back exactly, code included", () => {
    for (const { answer } of MOBILE_ANSWERS) expect(answerChunks(answer).join("")).toBe(answer);
  });
});
