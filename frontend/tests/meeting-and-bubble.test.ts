import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { generateAnswer, MEETING_GOAL_RULE, MEETING_RULE } from "@/lib/server-answer";
import { DEFAULT_SETUP, MEETING_GOAL_LIMIT, readSetup, setupPreferences } from "@/lib/desktop-setup";
import { DesktopBubble } from "@/components/desktop/desktop-bubble";
import { openAIReply as reply } from "./fixtures/openai";

const fetchMock = vi.fn();
const ok = { requests_answer: true, speaker_role: "interviewer", question: "They think the price is high", answer: "I hear you. Most clients get their money back in leads within two months. Shall we start with the basic plan?", evidence_indices: [] };
const sent = (call = 0) => JSON.parse(String(fetchMock.mock.calls[call][1]?.body));
const input = (call = 0) => JSON.parse(sent(call).input);
const GOAL = "Sales call with a US client about my website design service. Plans start at $499/month.\nGoal: close the deal today.";

beforeEach(() => { vi.clearAllMocks(); vi.stubGlobal("fetch", fetchMock); vi.stubEnv("OPENAI_API_KEY", "test-only-placeholder"); });
afterEach(() => { vi.unstubAllEnvs(); vi.unstubAllGlobals(); });

describe("a meeting with a goal", () => {
  it("steers replies toward the user's goal and answers the other side's statements, not only questions", async () => {
    fetchMock.mockResolvedValueOnce(reply(ok));
    await generateAnswer("Honestly that's more than we budgeted for", { session_type: "meeting", meeting_goal: GOAL });
    expect(input().preferences.meeting_goal).toBe(GOAL);
    expect(sent().instructions).toContain(MEETING_RULE);
    expect(sent().instructions).toContain(MEETING_GOAL_RULE);
    expect(MEETING_RULE).toContain("raises a concern, objection or request");
    // A meeting reply is a few sentences to say next: no tacked-on example and no interview story shape.
    expect(sent().instructions).not.toContain("Include exactly one short, simple, relevant example");
  });

  it("gives no STAR story shape in a meeting", async () => {
    fetchMock.mockResolvedValueOnce(reply(ok));
    await generateAnswer("Tell me about a time you delivered a site like this", { session_type: "meeting", meeting_goal: GOAL });
    expect(sent().instructions).not.toContain("QUESTION TYPE: behavioral");
  });

  it("caps a long goal", async () => {
    fetchMock.mockResolvedValueOnce(reply(ok));
    await generateAnswer("What do you charge?", { session_type: "meeting", meeting_goal: "x".repeat(5000) });
    expect(input().preferences.meeting_goal).toHaveLength(1000);
  });

  it("a meeting without a goal still answers concerns, without the goal rule", async () => {
    fetchMock.mockResolvedValueOnce(reply(ok));
    await generateAnswer("We need this by Friday", { session_type: "meeting" });
    expect(sent().instructions).toContain(MEETING_RULE);
    expect(sent().instructions).not.toContain(MEETING_GOAL_RULE);
  });

  it("an interview gets no meeting rules", async () => {
    fetchMock.mockResolvedValueOnce(reply({ ...ok, question: "What is Java?" }));
    await generateAnswer("What is Java?", { session_type: "interview", meeting_goal: GOAL });
    expect(sent().instructions).not.toContain(MEETING_RULE);
    expect(sent().instructions).not.toContain(MEETING_GOAL_RULE);
  });
});

describe("the meeting goal in setup", () => {
  it("is kept with its line breaks, cleaned and capped", () => {
    expect(DEFAULT_SETUP.meetingGoal).toBe("");
    expect(readSetup(JSON.stringify({ meetingGoal: "Line one\r\nLine two\u0007" })).meetingGoal).toBe("Line one\nLine two");
    expect(readSetup(JSON.stringify({ meetingGoal: "x".repeat(MEETING_GOAL_LIMIT + 50) })).meetingGoal).toHaveLength(MEETING_GOAL_LIMIT);
    expect(readSetup(JSON.stringify({ meetingGoal: 42 })).meetingGoal).toBe("");
  });

  it("is sent only for a meeting", () => {
    const setup = { ...DEFAULT_SETUP, meetingGoal: "  Close the deal  " };
    expect(setupPreferences({ ...setup, sessionType: "meeting" }).meeting_goal).toBe("Close the deal");
    expect(setupPreferences({ ...setup, sessionType: "interview" }).meeting_goal).toBeUndefined();
    expect(setupPreferences({ ...setup, sessionType: "meeting", meetingGoal: "   " }).meeting_goal).toBeUndefined();
  });
});

describe("the minimized bubble", () => {
  const render = (props: Parameters<typeof DesktopBubble>[0]) => renderToStaticMarkup(createElement(DesktopBubble, props));

  it("is only the round logo, with a live dot and a count of new answers", () => {
    const markup = render({ onOpen: () => undefined, onMove: () => undefined, listening: true, unread: 3 });
    expect(markup).toContain('aria-label="Open InterviewWin, 3 new answers"');
    expect(markup).toContain("iwd-bubble-live");
    expect(markup).toContain(">3</b>");
    expect(markup).not.toContain("min");
    expect(markup).not.toContain("is-os-drag");
  });

  it("caps the count, and uses an OS drag ring where the page cannot move the window", () => {
    const markup = render({ onOpen: () => undefined, unread: 12 });
    expect(markup).toContain(">9+</b>");
    expect(markup).toContain("is-os-drag");
    expect(render({ onOpen: () => undefined })).toContain('aria-label="Open InterviewWin"');
  });
});
