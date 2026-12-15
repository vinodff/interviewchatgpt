import { describe, expect, it } from "vitest";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { buildRepoIndex, parseRepoSnapshot, repoDebugCode, repoDebugMap, repoTree } from "@/lib/repo-index";
import { REPO_CODE_LIMITS, REPO_MAP_LIMIT, sanitizeProjectNotes, sanitizeRepoCode, sanitizeSearchTerms, sanitizeThink } from "@/lib/screen-debug";
import { reduceAnswerEntries, refineOptionsFor, refinePrompt } from "@/lib/desktop-answers";
import { thinksFirst } from "@/lib/server-answer";
import { AnswerText } from "@/components/desktop/answer-text";

const userCard = Array.from({ length: 80 }, (_, index) => index === 39 ? "export function UserCard({ users }: Props) {"
  : index === 41 ? "  return users.map(user => <li>{user.name}</li>);" : `// card line ${index + 1}`).join("\n");
const repo = (extra: Array<{ path: string; text: string }> = []) => buildRepoIndex(parseRepoSnapshot({ name: "shop", files: [
  { path: "package.json", text: JSON.stringify({ dependencies: { next: "16.4.6", react: "19" } }) },
  { path: "src/components/UserCard.tsx", text: userCard },
  { path: "src/lib/api.ts", text: "export async function fetchUsers() {\n  const response = await fetch('/api/users');\n  return response.json();\n}" },
  { path: "app/services/user.py", text: Array.from({ length: 30 }, (_, index) => index === 9 ? "    return db.users[user_id]" : `# user line ${index + 1}`).join("\n") },
  ...extra,
] })!);

describe("repository code for a bug on screen", () => {
  it("reads the lines around the file and line a stack trace names, numbered", () => {
    const [piece] = repoDebugCode(repo(), ["src/components/UserCard.tsx:42"], "TypeError in UserCard.tsx");
    // 20 lines before the line and 30 after, joined with the UserCard component it names (to the file's end).
    expect(piece).toMatchObject({ path: "src/components/UserCard.tsx", start: 22, end: 80 });
    expect(piece.text.split("\n")[0]).toBe("22| // card line 22");
    expect(piece.text).toContain("42|   return users.map(user => <li>{user.name}</li>);");
  });

  it("finds the file from a Windows path, a webpack path, a compiler error or a Python traceback", () => {
    const index = repo();
    for (const term of ["C:\\MY Projects\\shop\\src\\components\\UserCard.tsx:42:7", "webpack-internal:///./src/components/UserCard.tsx:42:13", "src/components/UserCard.tsx(42,5): error TS2339"]) {
      expect(repoDebugCode(index, [term])[0]).toMatchObject({ path: "src/components/UserCard.tsx", start: 22 });
    }
    expect(repoDebugCode(index, ['File "/srv/app/services/user.py", line 10, in get_user'])[0]).toMatchObject({ path: "app/services/user.py", start: 1, end: 30 });
  });

  it("reads the definitions of the functions the error names, and short files whole", () => {
    const pieces = repoDebugCode(repo(), ["fetchUsers", "UserCard.tsx"]);
    expect(pieces.map(piece => piece.path)).toEqual(expect.arrayContaining(["src/lib/api.ts", "src/components/UserCard.tsx"]));
    expect(pieces.find(piece => piece.path === "src/lib/api.ts")?.text).toContain("1| export async function fetchUsers() {");
    // A file named without a line, and short enough, is read whole.
    expect(pieces.find(piece => piece.path === "src/components/UserCard.tsx")).toMatchObject({ start: 1, end: 80 });
  });

  it("stays within the limits the server keeps, however much the error names", () => {
    const big = Array.from({ length: 40 }, (_, file) => ({ path: `src/big/file${file}.ts`, text: Array.from({ length: 400 }, (_, line) => `export const value${file}_${line} = "${"x".repeat(60)}";`).join("\n") }));
    const pieces = repoDebugCode(repo(big), big.map((file, at) => `${file.path}:${100 + at}`));
    expect(pieces.length).toBeLessThanOrEqual(REPO_CODE_LIMITS.pieces);
    expect(pieces.reduce((sum, piece) => sum + piece.text.length, 0)).toBeLessThanOrEqual(REPO_CODE_LIMITS.totalChars);
    for (const piece of pieces) expect(piece.text.length).toBeLessThanOrEqual(REPO_CODE_LIMITS.pieceChars);
    expect(sanitizeRepoCode(pieces)).toEqual(pieces);
  });

  it("finds nothing without a repository or a match", () => {
    expect(repoDebugCode(null, ["src/x.ts:1"])).toEqual([]);
    expect(repoDebugCode(repo(), ["src/missing.ts:4"])).toEqual([]);
  });
});

describe("the repository map sent with screenshots", () => {
  it("lists the files by folder", () => {
    const tree = repoTree(repo());
    expect(tree).toContain("src/components/ UserCard.tsx");
    expect(tree).toContain("./ package.json");
  });

  it("shortens big folders, then counts only, then keeps the biggest folders", () => {
    const many = Array.from({ length: 300 }, (_, at) => ({ path: `src/f${at % 60}/file-${at}.ts`, text: `export const a${at} = ${at};` }));
    const index = repo(many);
    expect(repoTree(index, 1500).length).toBeLessThanOrEqual(1500);
    expect(repoTree(index, 1500)).toMatch(/\(\d+ files\)/);
    expect(repoTree(index, 200)).toMatch(/more folders$/);
    const map = repoDebugMap(index);
    expect(map.length).toBeLessThanOrEqual(REPO_MAP_LIMIT);
    expect(map).toContain("Repository: shop");
    expect(map).toContain("Files by folder:");
  });
});

describe("what the analyze route accepts", () => {
  it("bounds repository code and drops what does not fit", () => {
    const pieces = Array.from({ length: 20 }, (_, at) => ({ path: `src/a${at}.ts`, start: 1, end: 50, text: "y".repeat(5000) }));
    const clean = sanitizeRepoCode(pieces)!;
    expect(clean.length).toBeLessThanOrEqual(REPO_CODE_LIMITS.pieces);
    expect(clean.every(piece => piece.text.length <= REPO_CODE_LIMITS.pieceChars)).toBe(true);
    expect(clean.reduce((sum, piece) => sum + piece.text.length, 0)).toBeLessThanOrEqual(REPO_CODE_LIMITS.totalChars);
    expect(sanitizeRepoCode([{ path: "a.ts", start: 1.5, end: 2, text: "x" }])).toBeNull();
    expect(sanitizeRepoCode({})).toBeNull();
  });

  it("accepts Think requests for bugs, coding problems and other hard questions only", () => {
    expect(sanitizeThink({ kind: "debug", question: "Bug\u0000 here" })).toEqual({ kind: "debug", question: "Bug  here" });
    expect(sanitizeThink({ kind: "question" })).toEqual({ kind: "question", question: "" });
    expect(sanitizeThink({ kind: "mcq", question: "x" })).toBeNull();
    expect(sanitizeThink(null)).toBeNull();
  });

  it("keeps search terms and notes short and plain", () => {
    expect(sanitizeSearchTerms(["a.ts:1", "a.ts:1", 5, "b\nc", ...Array(20).fill("z")])).toEqual(["a.ts:1", "b c", "z"]);
    expect(sanitizeSearchTerms("a.ts")).toEqual([]);
    expect(sanitizeProjectNotes(`line one\r\nline\u0007 two${"n".repeat(3000)}`)).toMatch(/^line one\nline  two/);
    expect(sanitizeProjectNotes("x".repeat(3000))).toHaveLength(2000);
  });
});

describe("Think mode on the answer card", () => {
  it("marks a Think answer from its question, and a bug from its kind", () => {
    let entries = reduceAnswerEntries([], { type: "question", generation_id: "g1", question: "TypeError in UserCard.tsx", keywords: [], thinking: true, screen_kind: "debug" });
    expect(entries[0]).toMatchObject({ thinking: true, screenKind: "debug" });
    expect(typeof entries[0].thinkingSince).toBe("number");
    entries = reduceAnswerEntries(entries, { type: "answer_complete", generation_id: "g1", answer: "**Problem:** x", evidence: [], keywords: [], latency_ms: 30000 });
    expect(entries[0]).toMatchObject({ done: true, thinking: true, screenKind: "debug", latencyMs: 30000 });
    const quick = reduceAnswerEntries([{ id: "g2", question: "Bug", answer: "", done: false }], { type: "answer_complete", generation_id: "g2", answer: "Fix it", evidence: [], keywords: [], latency_ms: 900, screen_kind: "debug" });
    expect(quick[0]).toMatchObject({ screenKind: "debug" });
    expect(quick[0]).not.toHaveProperty("thinking");
  });

  it("offers debugging follow-ups on a bug, even when its answer has code", () => {
    expect(refineOptionsFor({ answer: "```ts\nx\n```", kind: "coding", screenKind: "debug" }).map(option => option.label)).toEqual(["Explain the cause", "Still broken?"]);
    expect(refinePrompt("next", "TypeError in UserCard.tsx")).toContain("did not solve it");
    expect(refinePrompt("cause", "TypeError in UserCard.tsx")).toContain("[TypeError in UserCard.tsx]");
  });

  it("keeps numbered fix steps counting across code blocks, and labels apart from their steps", () => {
    const markup = renderToStaticMarkup(createElement(AnswerText, { answer: "**Fix:**\n1. Open `src/a.ts`.\n```ts\nconst a = 1;\n```\n2. Restart the server." }));
    expect(markup).toContain("<p><strong>Fix:</strong></p><ol><li>Open <code>src/a.ts</code>.</li></ol>");
    expect(markup).toContain('<ol start="2"><li>Restart the server.</li></ol>');
  });
});

describe("the Auto AI model for spoken questions", () => {
  it("thinks first for code, system design and debugging, and answers everything else at once", () => {
    const auto = { answer_model: "auto" };
    expect(thinksFirst(auto, "Write a function to reverse a linked list", true, false)).toBe(true);
    expect(thinksFirst(auto, "Design a URL shortener", false, false)).toBe(true);
    expect(thinksFirst(auto, "Why does my build fail with this error?", false, false)).toBe(true);
    expect(thinksFirst(auto, "What is a REST API?", false, false)).toBe(false);
    expect(thinksFirst(auto, "Tell me about a time you made an error", false, false)).toBe(false);
    expect(thinksFirst(auto, "Write a function to reverse a list", true, true)).toBe(false);
    expect(thinksFirst({ answer_model: "fast" }, "Design a URL shortener", true, false)).toBe(false);
    expect(thinksFirst({ answer_model: "smart" }, "What is a REST API?", false, false)).toBe(true);
    expect(thinksFirst({}, "Design a URL shortener", true, false)).toBe(false);
  });
});
