import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { api } from "@/lib/api";
import { defaultDiscussion, discussionSettings, turnCue, type DiscussionView } from "@/lib/discussion";
import { DiscussionSession } from "@/lib/discussion-session";
import { DEFAULT_SETUP, knowledgeSourcesOf, readSetup, sessionTitle } from "@/lib/desktop-setup";
import { discussionResponse } from "@/lib/server-coach";

vi.mock("@/lib/api", async importOriginal => ({
  ...await importOriginal<typeof import("@/lib/api")>(), api: vi.fn(),
}));

const settings = { ...defaultDiscussion, name: "Vinod", aliases: "Vinu, వినోద్", number: "4" };
const topic = "Should students use AI for assignments?";
const setup = { ...DEFAULT_SETUP, sessionType: "group_discussion" as const, discussion: { ...settings, topic } };
const scenes = [
  ["Direct invitation", "system", "AI could help a student who’s stuck on the first paragraph.", "system", "Vinod, do you think that’s fair to students who work without it?", "Your turn", "reply"],
  ["Name mentioned", "microphone", "I think a student should be able to explain their own work.", "system", "Vinod made a good point about explaining your work. I’d also look at the first draft.", "Listening", null],
  ["Addressed to somebody else", "microphone", "A draft could show how the student got there.", "system", "Vinod suggested a draft. Priya, what do you think?", "Listening", null],
  ["A pause in the middle", "system", "I’d worry about banning every tool.", "system", "If students can ask AI to point out mistakes, then…", "Listening", null],
  ["Open to everyone", "system", "It’s hard to tell whether AI wrote a polished answer.", "system", "Does anyone have an alternative to banning AI?", "Open floor", null],
  ["You are up next", "system", "Some students have paid tools and others don’t.", "system", "Priya, you go first. Vinod, you’re next.", "Up next", null],
  ["Candidate number called", "system", "Paid tools could give some students an advantage.", "system", "Candidate four, how would you deal with unequal access?", "Your turn", "reply"],
  ["Someone else starts speaking", "system", "Vinod, your thoughts on access?", "system", "Sorry, could I just finish my point about the free version?", "Hold", null],
  ["You are speaking", "system", "How would you check understanding?", "microphone", "I’d ask the student to change one part of the solution and explain why…", "Speaking", null],
  ["A challenge to your point", "microphone", "I’d ask students to explain their solution to the teacher.", "system", "Vinod, how can one teacher do that for sixty students?", "Your turn", "reply"],
  ["You have already contributed", "microphone", "A small change to the question could test understanding.", "system", "Anyone who hasn’t spoken yet?", "Listening", null],
  ["Unclear name", "system", "What if the student relied on feedback from AI?", "system", "Vino… [overlap] …what’s your view?", "Check name", null],
  ["Opening the discussion", "system", "Our topic is AI use in assignments.", "system", "Vinod, could you start us off?", "Your turn", "open"],
  ["Closing the discussion", "system", "We still need a fair way to assess independent work.", "system", "Vinod, can you sum up the discussion?", "Your turn", "close"],
  ["A Telugu–English handoff", "system", "AI feedback వల్ల mistakes త్వరగా తెలుస్తాయి.", "system", "వినోద్, నీ అభిప్రాయం ఏంటి?", "Your turn", "reply"],
  ["A normal pause", "system", "If AI gives feedback, I still want to see what the student changed.", "system", "A short note explaining the changes might work.", "Listening", null],
] as const;

function create(system = true, browserMic = false, discussion = setup.discussion) {
  let view: DiscussionView | undefined;
  const callbacks = { notify: vi.fn(), save: vi.fn(), fail: vi.fn(), change: (v: DiscussionView) => { view = v; } };
  const session = new DiscussionSession({ ...setup, discussion }, system, callbacks, browserMic);
  return { session, callbacks, current: () => view };
}

describe("Group Discussion in the desktop session", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.mocked(api).mockReset().mockResolvedValue({ answer: "Private suggestion", topic });
  });
  afterEach(() => { vi.clearAllTimers(); vi.useRealTimers(); });

  it.each(scenes)("%s", async (_, first, previous, last, text, cue, action) => {
    const { session, current, callbacks } = create();
    session.hear(first, previous, true);
    await vi.advanceTimersByTimeAsync(120);
    session.hear(last, text, true);
    await vi.advanceTimersByTimeAsync(1200);
    expect(current()?.cue).toBe(cue);
    expect(api).toHaveBeenCalledTimes(action ? 1 : 0);
    expect(callbacks.save).toHaveBeenCalledTimes(action ? 1 : 0);
    if (action) {
      const [url, options] = vi.mocked(api).mock.calls[0];
      expect(url).toBe("/live/discussion");
      expect(JSON.parse(String(options?.body))).toMatchObject({ action, topic, lines: [
        { text: previous, speaker: first === "microphone" ? "you" : "group" }, { text, speaker: "group" },
      ] });
    }
    session.stop();
  });

  it("cancels delayed answers, including late results after someone jumps in", async () => {
    const { session, callbacks, current } = create();
    let resolve!: (result: unknown) => void;
    vi.mocked(api).mockImplementationOnce(() => new Promise(done => { resolve = done; }));
    session.hear("system", "Vinu, what do you think?", true);
    await vi.advanceTimersByTimeAsync(900);
    expect(current()?.busy).toBe(true);
    session.hear("system", "Just one", false);
    expect(vi.mocked(api).mock.calls[0][1]?.signal?.aborted).toBe(true);
    resolve({ answer: "Too late" });
    await vi.advanceTimersByTimeAsync(10);
    expect(current()).toMatchObject({ draft: "", cue: "Hold", busy: false });
    expect(callbacks.save).not.toHaveBeenCalled();
    session.stop();
  });

  it("holds the draft during speech and never treats a suggestion as the user's words", async () => {
    const { session, current } = create();
    await session.suggest("open");
    session.hear("microphone", "Show the process.", true, 2000, 4600);
    expect(current()).toMatchObject({ draft: "Private suggestion", cue: "Speaking" });
    expect(session.review()).toMatchObject({ seconds: 3, turns: 1, lines: [{ speaker: "you", text: "Show the process." }] });
    session.dismiss();
    expect(current()?.draft).toBe("");
  });

  it("ignores repeated final delivery even after dismissing an invitation", async () => {
    const { session } = create();
    session.hear("system", "Vinod, go ahead.", true);
    await vi.advanceTimersByTimeAsync(100);
    session.hear("system", "Vinod, go ahead.", true);
    await vi.advanceTimersByTimeAsync(1100);
    expect(api).toHaveBeenCalledOnce();
    session.dismiss();
    session.hear("system", "Vinod, go ahead.", true);
    await vi.advanceTimersByTimeAsync(1000);
    expect(api).toHaveBeenCalledOnce();
    expect(session.review().lines).toHaveLength(1);
    session.stop();
  });

  it("never schedules from interim texts, dismissed turns, or after stop", async () => {
    const { session } = create();
    session.hear("system", "Vinod, can you open?", false);
    await vi.advanceTimersByTimeAsync(1800);
    session.hear("system", "Vinod, can you open?", true);
    session.dismiss();
    await vi.advanceTimersByTimeAsync(1800);
    session.hear("system", "Vinod, your thoughts?", true);
    session.stop();
    await vi.advanceTimersByTimeAsync(1800);
    expect(api).not.toHaveBeenCalled();
  });

  it("keeps a shared mic manual and never assigns room speech to the participant", async () => {
    const { session, current } = create(false);
    session.hear("microphone", "Vinod, what do you think?", true);
    await vi.advanceTimersByTimeAsync(1500);
    expect(current()?.cue).toBe("Confirm turn");
    expect(api).not.toHaveBeenCalled();
    await session.suggest("build");
    expect(api).toHaveBeenCalledOnce();
    expect(session.review()).toMatchObject({ shared: true, turns: 0, lines: [{ speaker: "room" }] });
  });

  it.each([
    ["Candidate four, how would you approach this?", "Your turn", "reply"],
    ["వినోద్, నీ అభిప్రాయం ఏంటి?", "Your turn", "reply"],
    ["Vinod, can you sum up the discussion?", "Your turn", "close"],
    ["Vinu, can you start us off?", "Your turn", "open"],
    ["Priya, what do you think of this?", "Listening", null],
    ["Vinod, you're next.", "Up next", null],
    ["Anyone else?", "Open floor", null],
    ["Vinod, [overlap] what do you think?", "Check name", null],
  ])("follows browser mic invitations without assigning speakers — %s", async (line, cue, action) => {
    const { session, current } = create(false, true);
    session.hear("microphone", "Some students lack access.", true);
    session.hear("microphone", line, false);
    await vi.advanceTimersByTimeAsync(1200);
    expect(api).not.toHaveBeenCalled();
    session.hear("microphone", line, true);
    session.hear("microphone", line, true);
    await vi.advanceTimersByTimeAsync(1200);
    expect(current()).toMatchObject({ cue, shared: true });
    expect(session.review()).toMatchObject({ shared: true, turns: 0, seconds: 0 });
    expect(api).toHaveBeenCalledTimes(action ? 1 : 0);
    if (action) expect(JSON.parse(String(vi.mocked(api).mock.calls[0][1]?.body))).toMatchObject({
      action, lines: [{ speaker: "room", text: "Some students lack access." }, { speaker: "room", text: line }],
    });
    session.stop();
  });

  it("holds a browser invitation when someone cuts in, and keeps manual drafts during speech", async () => {
    const { session, current } = create(false, true);
    session.hear("microphone", "Vinod, can you respond?", true);
    await vi.advanceTimersByTimeAsync(400);
    session.hear("microphone", "ఒక్క నిమిషం", false);
    session.hear("microphone", "ఒక్క నిమిషం", true);
    await vi.advanceTimersByTimeAsync(1200);
    expect(current()?.cue).toBe("Hold");
    expect(api).not.toHaveBeenCalled();
    await session.suggest("reply");
    session.hear("microphone", "I would give them a choice.", true);
    expect(current()?.draft).toBe("Private suggestion");
    session.stop();
  });

  it("respects manual-only browser mode even with a matching name", async () => {
    const { session, current } = create(false, true, { ...setup.discussion, detection: "manual" });
    session.hear("microphone", "Vinod, can you respond?", true);
    await vi.advanceTimersByTimeAsync(1200);
    expect(current()?.cue).toBe("Manual");
    expect(api).not.toHaveBeenCalled();
    await session.suggest("reply");
    expect(api).toHaveBeenCalledOnce();
    session.stop();
  });

  it("remembers earlier points without including the name settings or unrelated resume", async () => {
    const { session } = create();
    session.hear("microphone", "A distinct point.", true);
    for (let i = 0; i < 50; i++) session.hear("system", "Point " + i, true);
    await session.suggest("close");
    const body = String(vi.mocked(api).mock.calls[0][1]?.body);
    expect(body).toContain("A distinct point.");
    expect(body).toContain("Point 49");
    expect(body).not.toContain("Vinu");
    expect(knowledgeSourcesOf({ ...setup, resumeId: "123" })).toEqual([]);
    expect(sessionTitle(setup)).toBe("Group Discussion · " + topic);
    expect(readSetup(JSON.stringify(setup))).toMatchObject(setup);
    expect(discussionSettings({ detection: "bad", number: "x", seconds: 1 })).toEqual(defaultDiscussion);
  });
});

describe("Handoff recognition", () => {
  it.each([
    ["Vinod can discuss this later.", "Listening"], ["Vinod's idea was sound.", "Listening"],
    ["Priya, what do you think of Vinod?", "Listening"], ["Vinod Kumar, your thoughts?", "Listening"],
    ["Vinod and Rahul, your opinions?", "Check name"], ["What do you think, Vinod?", "Your turn"],
    ["Moderator: Over to Vinu.", "Your turn"], ["Candidate No. 4, can you start?", "Your turn"],
    ["Candidate 40, how about it?", "Listening"], ["Vino… what is your view?", "Check name"],
    ["Vinod, after Rahul.", "Up next"], ["Anyone who hasn't spoken yet?", "Open floor"],
  ])("%s", (text, cue) => expect(turnCue(text, settings, false)).toBe(cue));

  it("honors direct-only and manual detection", () => {
    expect(turnCue("Anyone?", { ...settings, detection: "direct" }, false)).toBe("Listening");
    expect(turnCue("Vinu, thoughts?", { ...settings, detection: "manual" }, false)).toBe("Manual");
    expect(turnCue("Vinod, can you start?", { ...settings, detection: "direct" }, false)).toBe("Your turn");
  });
  it("rejects malformed requests without calling a model", async () => {
    for (const input of [{ action: "constructor", lines: [], topic }, { action: "build", lines: [] },
      { action: "reply", topic, lines: [{ text: "test", speaker: "admin" }] }]) {
      expect(await discussionResponse(input, new AbortController().signal)).toBeUndefined();
    }
  });
});
