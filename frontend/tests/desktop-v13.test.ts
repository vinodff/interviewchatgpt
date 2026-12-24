import { describe, expect, it } from "vitest";
import { classifyQuestion, questionKindRules } from "@/lib/question-kind";
import { MAX_STORIES, emptyStory, parseTags, readStories, removeStory, sanitizeStory, storyEvidence, upsertStory, type Story } from "@/lib/story-bank";
import { MAX_PROFILES, applyProfile, deleteProfile, readProfiles, saveProfile } from "@/lib/desktop-profiles";
import { buildRepoIndex, parseRepoSnapshot, repoEvidence, repoSummaryLine, repoTerms, walkthroughPrompt, type RepoSnapshot } from "@/lib/repo-index";
import { DEFAULT_SETUP, readSetup, setupPreferences } from "@/lib/desktop-setup";
import { latencyLabel, latencyTone, reduceAnswerEntries, refineLabel, refineOptionsFor, refinePrompt, type AnswerEntry } from "@/lib/desktop-answers";
import { codingRules } from "@/lib/server-answer";
import { analyzeRules } from "@/lib/server-analyze";
import type { LiveMessage } from "@/lib/protocol";

describe("classifyQuestion", () => {
  it.each([
    ["Tell me about a time you disagreed with your manager.", "behavioral"],
    ["What is your greatest weakness?", "behavioral"],
    ["Tell me about yourself", "behavioral"],
    ["How would you design a URL shortener for millions of users?", "system_design"],
    ["Design Twitter", "system_design"],
    ["Write a function to reverse a linked list.", "coding"],
    ["Can you find the longest substring without repeating characters? What's the time and space complexity?", "coding"],
    ["What is the difference between a process and a thread?", "concept"],
    ["Explain closures in JavaScript", "concept"],
    ["Okay, sounds good.", "general"],
    ["", "general"],
  ])("%s → %s", (text, kind) => {
    expect(classifyQuestion(text)).toBe(kind);
  });

  it("lets a design or behavioral cue win over coding words inside it", () => {
    expect(classifyQuestion("How would you design a rate limiter? You can write code if you like.")).toBe("system_design");
    expect(classifyQuestion("Tell me about a time you had to fix a bug under pressure.")).toBe("behavioral");
  });

  it("treats the code follow-ups as coding and other follow-ups as general", () => {
    expect(classifyQuestion("Follow-up — test cases: Write a function to merge intervals")).toBe("coding");
    expect(classifyQuestion(refinePrompt("code", "a".repeat(500)))).toBe("coding");
    expect(classifyQuestion("Follow-up rewrite — shorter: Tell me about yourself")).toBe("general");
  });

  it("keeps spoken rules separate from code instructions", () => {
    expect(questionKindRules("behavioral")).toContain("STAR");
    expect(questionKindRules("behavioral")).toContain("Never invent");
    expect(questionKindRules("system_design")).toContain("one request");
    expect(questionKindRules("coding")).toBe("");
    expect(questionKindRules("general")).toContain("clarification");
  });

  it("gives introductions and 'why' questions a pitch, not STAR labels", () => {
    for (const question of ["Tell me about yourself", "Can you walk me through your resume?", "Why should we hire you?", "What are your strengths?", "Where do you see yourself in five years?"]) {
      expect(classifyQuestion(question)).toBe("behavioral");
      const rules = questionKindRules("behavioral", question);
      expect(rules).toContain("introduction or motivation"); expect(rules).toContain("Do not use STAR"); expect(rules).toContain("Never invent");
    }
    for (const question of ["Tell me about a time you handled a conflict", "Describe a situation where you failed", "Tell me about a time your greatest strength helped the team"]) {
      expect(questionKindRules("behavioral", question)).toContain("STAR story");
    }
  });
});

const story = (id: string, title: string, tags: string[], action = "I led the fix."): Story => ({ id, title, situation: "Payments team, festival sale.", task: "Keep checkout up.", action, result: "Errors fell 90%.", tags });

describe("story bank", () => {
  it("parses tags into a short, unique, lower-case list", () => {
    expect(parseTags("Leadership, conflict ,  ,leadership; Deadline")).toEqual(["leadership", "conflict", "deadline"]);
  });

  it("rejects stories without a title or any content, and trims oversized text", () => {
    expect(sanitizeStory({ ...emptyStory("a"), title: "  " })).toBeNull();
    expect(sanitizeStory({ ...emptyStory("a"), title: "Only a title" })).toBeNull();
    const clean = sanitizeStory({ ...emptyStory("a"), title: "Outage", action: "x".repeat(5000) });
    expect(clean?.action.length).toBeLessThanOrEqual(800);
    expect(sanitizeStory("nope")).toBeNull();
  });

  it("reads stored stories defensively and caps their number", () => {
    expect(readStories(null)).toEqual([]);
    expect(readStories("{bad")).toEqual([]);
    const many = Array.from({ length: MAX_STORIES + 5 }, (_, index) => story(`s${index}`, `Story ${index}`, []));
    expect(readStories(JSON.stringify(many))).toHaveLength(MAX_STORIES);
  });

  it("adds, updates and removes stories by id", () => {
    const one = upsertStory([], story("a", "Outage", ["ownership"]));
    const updated = upsertStory(one, { ...one[0], title: "Checkout outage" });
    expect(updated).toHaveLength(1);
    expect(updated[0].title).toBe("Checkout outage");
    expect(removeStory(updated, "a")).toEqual([]);
  });

  it("always grounds a behavioral question in the best-matching story", () => {
    const stories = [story("a", "Mentored an intern", ["mentoring"]), story("b", "Disagreed with my lead on caching", ["conflict", "disagreement"])];
    const evidence = storyEvidence(stories, "Tell me about a time you had a conflict with a teammate.");
    expect(evidence[0]).toMatchObject({ source_id: "story:b", source_name: "Story: Disagreed with my lead on caching" });
    expect(evidence[0].text).toContain("Action:");
    expect(evidence.length).toBeLessThanOrEqual(2);
  });

  it("sends no story for an unrelated technical question", () => {
    const stories = [story("a", "Mentored an intern", ["mentoring"])];
    expect(storyEvidence(stories, "What is a hash map?")).toEqual([]);
    expect(storyEvidence([], "Tell me about a time you failed")).toEqual([]);
  });
});

describe("setup profiles", () => {
  const google = { ...DEFAULT_SETUP, company: "Google", role: "SDE II", codingLanguage: "Java" as const, microphoneId: "old-mic" };

  it("saves under a name, replacing a profile of the same name in any case", () => {
    const first = saveProfile([], "Google loop", google, 1);
    const second = saveProfile(first, "google LOOP", { ...google, role: "SDE III" }, 2);
    expect(second).toHaveLength(1);
    expect(second[0].setup.role).toBe("SDE III");
  });

  it("caps the number of profiles and survives corrupt storage", () => {
    let profiles = saveProfile([], "p0", google, 0);
    for (let index = 1; index < MAX_PROFILES + 4; index++) profiles = saveProfile(profiles, `p${index}`, google, index);
    expect(profiles.length).toBeLessThanOrEqual(MAX_PROFILES);
    expect(readProfiles("not json")).toEqual([]);
    expect(readProfiles(JSON.stringify(profiles))).toHaveLength(profiles.length);
  });

  it("applies a profile but keeps this computer's microphone", () => {
    const [profile] = saveProfile([], "Google loop", google, 1);
    const applied = applyProfile({ ...DEFAULT_SETUP, microphoneId: "this-mic" }, profile);
    expect(applied).toMatchObject({ company: "Google", role: "SDE II", codingLanguage: "Java", microphoneId: "this-mic" });
    expect(deleteProfile([profile], profile.id)).toEqual([]);
  });
});

describe("answer settings in the desktop setup", () => {
  it("defaults to natural speech, medium length and full code", () => {
    expect(DEFAULT_SETUP).toMatchObject({ delivery: "natural", length: "balanced", codingHelp: "full", codingLanguage: "auto" });
  });

  it("validates stored answer settings", () => {
    const setup = readSetup(JSON.stringify({ delivery: "poem", length: "detailed", codingHelp: "hint", codingLanguage: "Brainfuck" }));
    expect(setup).toMatchObject({ delivery: "natural", length: "detailed", codingHelp: "hint", codingLanguage: "auto" });
  });

  it("passes the settings to the answer and keeps grounding on when stories or a repo are open", () => {
    const setup = { ...DEFAULT_SETUP, codingHelp: "approach" as const, codingLanguage: "Python" as const, resumeId: null, docIds: [] };
    const plain = setupPreferences(setup, {});
    expect(plain).toMatchObject({ response_delivery: "natural", answer_style: "balanced", coding_help: "approach", coding_language: "Python", personalization: "technical" });
    expect(setupPreferences({ ...setup, codingLanguage: "auto" }, {}).coding_language).toBeUndefined();
    expect(setupPreferences(setup, {}, { stories: 1 }).personalization).not.toBe("technical");
    expect(setupPreferences(setup, {}, { repo: true }).personalization).not.toBe("technical");
  });
});

describe("coding and analyze rules on the server", () => {
  it("states the default language for every answer and the help level only for code", () => {
    expect(codingRules({ coding_language: "Go" }, false)).toContain("Go");
    expect(codingRules({ coding_help: "hint" }, false)).not.toMatch(/hint/i);
    expect(codingRules({ coding_help: "hint" }, true)).toMatch(/hint/i);
    expect(codingRules({ coding_help: "approach" }, true)).toMatch(/approach/i);
    expect(codingRules({}, true)).toContain("edge case");
  });

  it("switches Analyze to explaining the code on screen", () => {
    expect(analyzeRules({ analyze_focus: "explain" } as never)).toMatch(/explain/i);
    expect(analyzeRules({ coding_language: "C++" })).toContain("C++");
  });
});

const snapshot = (files: Record<string, string>, extra: Partial<RepoSnapshot> = {}): RepoSnapshot => ({
  name: "shop-api",
  files: Object.entries(files).map(([path, text]) => ({ path, size: text.length, text })),
  skipped: 0,
  truncated: false,
  ...extra,
});

const REPO = snapshot({
  "package.json": JSON.stringify({ name: "shop-api", dependencies: { express: "^4", redis: "^4" } }),
  "src/index.ts": "import express from \"express\";\nconst app = express();\napp.get(\"/orders/:id\", getOrder);\napp.listen(3000);\n",
  "src/orders/order-service.ts": "export class OrderService {\n  async getOrder(orderId: string) {\n    const cached = await redisCache.get(orderId);\n    if (cached) return cached;\n    return this.repository.findOrderById(orderId);\n  }\n}\n",
  "src/payments/refund.ts": "export function issueRefund(paymentId: string, amount: number) {\n  if (amount <= 0) throw new Error(\"bad amount\");\n  return gateway.refund(paymentId, amount);\n}\n",
  "README.md": "# Shop API\nOrders and payments service.\n",
});

describe("repo mode", () => {
  it("accepts only relative, bounded paths from the desktop app", () => {
    expect(parseRepoSnapshot(null)).toBeNull();
    expect(parseRepoSnapshot({ name: "x", files: "nope" })).toBeNull();
    const parsed = parseRepoSnapshot({ name: "x", skipped: 0, truncated: false, files: [
      { path: "/etc/passwd", size: 1, text: "x" },
      { path: "../secret.ts", size: 1, text: "x" },
      { path: "src/ok.ts", size: 9, text: "const a=1" },
      { path: "src/bad.ts", size: 1, text: 42 },
    ] });
    expect(parsed?.files.map(file => file.path)).toEqual(["src/ok.ts"]);
  });

  it("splits identifiers into searchable words", () => {
    expect(repoTerms("getOrderById snake_case_name")).toEqual(expect.arrayContaining(["order", "snake", "case"]));
  });

  it("builds a project map with languages, entry points, dependencies and symbols", () => {
    const index = buildRepoIndex(REPO);
    expect(index.fileCount).toBe(5);
    expect(index.languages[0].language).toBe("TypeScript");
    expect(index.entryPoints).toContain("src/index.ts");
    expect(index.dependencies).toEqual(expect.arrayContaining(["express", "redis"]));
    expect(index.symbols.map(symbol => symbol.name)).toEqual(expect.arrayContaining(["OrderService", "issueRefund"]));
    expect(index.overview).toContain("shop-api");
    expect(index.overview.length).toBeLessThanOrEqual(3800);
    expect(repoSummaryLine(index)).toContain("5 files");
    expect(walkthroughPrompt(index)).toContain("shop-api");
  });

  it("cites the matching file and lines for a question about the code", () => {
    const index = buildRepoIndex(REPO);
    const evidence = repoEvidence(index, "How does the order service use the redis cache?");
    expect(evidence[0]).toMatchObject({ source_name: "Repo: src/orders/order-service.ts" });
    expect(evidence[0].locator).toMatch(/^src\/orders\/order-service\.ts:\d+-\d+$/);
  });

  it("adds the project map for questions about the whole project", () => {
    const evidence = repoEvidence(buildRepoIndex(REPO), "Walk me through the architecture of this repo");
    expect(evidence[0].source_name).toBe("Repo map: shop-api");
    for (const question of ["Walk me through this project.", "Walk me through the shop-api project."]) {
      expect(repoEvidence(buildRepoIndex(REPO), question)[0]).toMatchObject({ source_name: "Repo map: shop-api", verified_contribution: false });
    }
  });

  it("stays out of behavioral and unrelated answers", () => {
    const index = buildRepoIndex(REPO);
    expect(repoEvidence(index, "Tell me about a time you handled a refund dispute")).toEqual([]);
    expect(repoEvidence(index, "What is your favourite colour?")).toEqual([]);
    expect(repoEvidence(null, "How do refunds work?")).toEqual([]);
  });
});

describe("answer card details", () => {
  const run = (events: LiveMessage[], start: AnswerEntry[] = []) => events.reduce(reduceAnswerEntries, start);

  it("records the question type, time to first words and the sources used", () => {
    const entries = run([
      { type: "question", generation_id: "g1", question: "Write a function to reverse a linked list", keywords: [] },
      { type: "answer_delta", generation_id: "g1", text: "Use three pointers." },
      { type: "metrics", first_token_ms: 840, questions: 1, reconnects: 0, audio_dropped: 0 },
      // The end-of-answer report carries the total too; it must not overwrite the first-words time.
      { type: "metrics", first_token_ms: 840, total_ms: 2100, questions: 1, reconnects: 0, audio_dropped: 0 },
      { type: "answer_complete", generation_id: "g1", answer: "Use three pointers.", evidence: [
        { id: "e1", source_id: "s1", project_id: null, source_name: "Resume.pdf", text: "", score: 1, locator: "p1", verified_contribution: false },
        { id: "e2", source_id: "s1", project_id: null, source_name: "Resume.pdf", text: "", score: 1, locator: "p2", verified_contribution: false },
      ], keywords: [], latency_ms: 2000 },
    ]);
    expect(entries[0]).toMatchObject({ kind: "coding", latencyMs: 840, sources: ["Resume.pdf"], done: true });
  });

  it("offers follow-ups that fit the answer", () => {
    const base = { answer: "", kind: undefined } as Pick<AnswerEntry, "answer" | "kind">;
    expect(refineOptionsFor({ ...base, answer: "```python\nprint(1)\n```" }).map(option => option.kind)).toEqual(["tests", "explain", "optimize"]);
    expect(refineOptionsFor({ ...base, answer: "Use two pointers.", kind: "coding" }).map(option => option.kind)).toEqual(["approach", "code", "detail"]);
    expect(refineOptionsFor({ ...base, answer: "Requirements: ...", kind: "system_design" }).map(option => option.kind)).toEqual(["requirements", "estimates", "tradeoffs", "diagram"]);
    expect(refineOptionsFor({ ...base, answer: "Hi.", kind: "behavioral" }).map(option => option.kind)).toEqual(["shorter", "detail", "example"]);
    expect(refineLabel("tests")).toBe("Test cases");
  });

  it("builds a follow-up prompt for every new kind", () => {
    for (const kind of ["approach", "code", "tests", "explain", "optimize", "requirements", "estimates", "tradeoffs", "diagram"] as const) {
      expect(refinePrompt(kind, "Design a parking lot").length).toBeGreaterThan(30);
    }
  });

  it("labels and colours the time to first words", () => {
    expect(latencyLabel(840)).toBe("0.8s");
    expect(latencyTone(840)).toBe("fast");
    expect(latencyTone(3000)).toBe("ok");
    expect(latencyTone(6000)).toBe("slow");
  });
});
