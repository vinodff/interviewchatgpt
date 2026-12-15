import { expect, test, type Page, type Request } from "@playwright/test";

// The desktop window with a stand-in for the app's bridge: a code folder is opened, and Analyze on a bug
// goes from a quick first look to Think mode, which reads the opened repository's code.
const SHOTS = process.env.E2E_DESKTOP_SHOTS || "";
const user = { id: "u-think", email: "think-e2e@example.com", name: "Ravi Test", plan: "free", github_username: "", profile: {}, preferences: {}, minutes_used: 2, minute_limit: 10 };
const userCard = Array.from({ length: 60 }, (_, index) => index === 41 ? "  return users.map(user => <li>{user.name}</li>);" : index === 39 ? "export function UserCard({ users }: Props) {" : `// line ${index + 1}`).join("\n");
const snapshot = { name: "shop", skipped: 0, truncated: false, files: [
  { path: "package.json", size: 60, text: JSON.stringify({ dependencies: { next: "16.4.6", react: "19.2.0" } }) },
  { path: "src/components/UserCard.tsx", size: userCard.length, text: userCard },
  { path: "src/lib/api.ts", size: 90, text: "export async function fetchUsers() {\n  const response = await fetch('/api/users');\n  return response.json();\n}" },
] };
const answer = [
  "**Problem:** TypeError: Cannot read properties of undefined (reading 'map').",
  "**Where:** src/components/UserCard.tsx, in UserCard, line 42.",
  "**Why:** users is undefined on the first render, before fetchUsers in src/lib/api.ts has finished.",
  "**Fix:**",
  "1. Open src/components/UserCard.tsx and give users a default value:",
  "```tsx\nexport function UserCard({ users = [] }: Props) {\n```",
  "2. Restart the dev server:",
  "```bash\nnpm run dev\n```",
  "**Check:** reload the page: the list renders and the console has no TypeError.",
].join("\n");

const debugAnswer = [
  "**Problem:** POST /api/posts returns 500.",
  "**Where:** `src/controllers/postController.js` line 83, in createPost.",
  "**Why:** the author is never set, and the schema requires it.",
  "**Fix:**",
  "1. `src/controllers/postController.js` line 83: pass the author.",
  "```diff\n- const post = new Post(req.body);\n+ const post = await Post.create({ title, body, author: userId });\n```",
  "Why: the schema rejects a post without an author.",
  "**Need to see:**",
  "1. Open src/models/Post.js and capture the whole file, then Analyze.",
].join("\n");

test.use({ viewport: { width: 1100, height: 900 }, permissions: ["microphone", "clipboard-read", "clipboard-write"], launchOptions: { args: ["--use-fake-ui-for-media-stream", "--use-fake-device-for-media-stream"] } });

async function desktopApp(page: Page) {
  await page.addInitScript(repo => {
    const noop = async () => undefined;
    (window as unknown as { iwDesktop: unknown }).iwDesktop = {
      layout: noop, minimize: noop, close: noop, openExternal: noop, signInWithGoogle: noop,
      setLive: async () => ({ registered: ["glance", "analyze"], unavailable: [] }),
      // A 1×1 JPEG stands in for the screen.
      captureScreen: async () => ({ image: "/9j/4AAQSkZJRgABAQAAAQABAAD/2wBDAAgGBgcGBQgHBwcJCQgKDBQNDAsLDBkSEw8UHRofHh0aHBwgJC4nICIsIxwcKDcpLDAxNDQ0Hyc5PTgyPC4zNDL/wAALCAABAAEBAREA/8QAFAABAAAAAAAAAAAAAAAAAAAACf/EABQQAQAAAAAAAAAAAAAAAAAAAAD/2gAIAQEAAD8AVN//2Q==", mime: "image/jpeg" }),
      capabilities: async () => ({ systemAudio: "none", platform: "win32", version: "1.3.0" }),
      onAuth: () => () => undefined, onShortcut: () => () => undefined,
      openRepo: async () => repo,
    };
  }, snapshot);
  const json = (body: unknown, status = 200) => ({ status, contentType: "application/json", body: JSON.stringify(body) });
  await page.route("**/api/auth/me", route => route.fulfill(json(user)));
  await page.route("**/api/sources", route => route.fulfill(json([])));
  await page.route("**/api/sessions", route => route.request().method() === "POST"
    ? route.fulfill(json({ id: "s-think", title: "Interview", status: "created", audio_mode: "microphone", retention: true, created_at: new Date().toISOString(), ended_at: null, summary: "", metrics: {} }, 201))
    : route.fulfill(json([])));
  await page.route(/\/api\/sessions\/s-think\/(usage|turn|stop)$/, route => route.fulfill(json(route.request().url().endsWith("/usage") ? { user } : { id: "s-think", status: "ended", ok: true })));
  await page.route("**/api/profile", route => route.fulfill(json(user)));
  await page.route("**/api/knowledge/search**", route => route.fulfill(json([])));
  await page.route("**/api/live/speech-ticket", route => route.fulfill(json({ token: "ek_e2e-think", expires_at: Date.now() + 600000 })));
  await page.routeWebSocket(/api\.openai\.com\/v1\/realtime/, ws => {
    ws.onMessage(() => undefined);
    ws.send(JSON.stringify({ type: "session.created", session: { type: "transcription" } }));
  });
  const analyses: Array<Record<string, unknown>> = [];
  await page.route("**/api/live/analyze", async route => {
    const body = JSON.parse((route.request() as Request).postData() || "{}") as Record<string, unknown>;
    analyses.push(body);
    const ndjson = (events: unknown[]) => ({ status: 200, contentType: "application/x-ndjson", body: events.map(event => JSON.stringify(event)).join("\n") + "\n" });
    const think = body.think as { kind?: string } | undefined;
    if (body.note && !think) {
      await route.fulfill(ndjson([{ type: "complete", requests_answer: true, speaker_role: "unknown", question: "Create post fails with 500", answer: debugAnswer, evidence: [], keywords: [], latency_ms: 4200, kind: "debug",
        screen_code: [{ file: "src/controllers/postController.js", code: "83| const post = await Post.create({ title, body });" }], unverified: ["const post = new Post(req.body);"] }]));
      return;
    }
    // After a Chat message, a plain Analyze in this test shows a coding problem.
    if (!think && analyses.some(item => item.note)) {
      await route.fulfill(ndjson([{ type: "complete", requests_answer: true, speaker_role: "unknown", question: "Two sum", answer: "```python\nprint(solve())\n```\nHidden tests: O(n).", evidence: [], keywords: [], latency_ms: 3000, kind: "coding_problem" }]));
      return;
    }
    if (think?.kind === "coding_problem") {
      await route.fulfill(ndjson([{ type: "complete", requests_answer: true, speaker_role: "unknown", question: "Two sum", answer: "```python\nimport sys\n```\nHidden tests: fixed input reading.", evidence: [], keywords: [], latency_ms: 9000, kind: "coding_problem", thought: true }]));
      return;
    }
    if (!think) {
      await route.fulfill(ndjson([{ type: "think", question: "TypeError in UserCard.tsx", kind: "debug", search_terms: ["src/components/UserCard.tsx:42", "UserCard"], project_notes: "Next.js shop. Bug: users undefined in UserCard." }]));
      return;
    }
    await new Promise(resolve => setTimeout(resolve, 2500));
    await route.fulfill(ndjson([
      { type: "preview", question: "TypeError in UserCard.tsx", answer: answer.slice(0, 80) },
      { type: "complete", requests_answer: true, speaker_role: "unknown", question: "TypeError in UserCard.tsx", answer, evidence: [], keywords: [], latency_ms: 18400, kind: "debug", thought: true, project_notes: "Next.js shop. Fixed: default users to []." },
    ]));
  });
  return analyses;
}

const shot = async (page: Page, name: string) => { if (SHOTS) await page.locator(".iwd-frame").screenshot({ path: `${SHOTS}/${name}.png` }); };

test("desktop Think mode: Analyze on a bug reads the opened repository and answers with the file, the cause and the fix", async ({ page }) => {
  test.setTimeout(60000);
  const errors: string[] = [];
  page.on("pageerror", error => errors.push(error.message));
  const analyses = await desktopApp(page);
  await page.goto("/desktop");

  await page.getByRole("button", { name: /Free session/ }).click();
  await page.getByText("More options", { exact: true }).click();
  await expect(page.getByText("Analyze finds bugs in it")).toBeVisible();
  await page.getByRole("button", { name: "Open folder" }).click();
  await expect(page.getByText(/shop · 3 files/)).toBeVisible();
  await expect(page.getByLabel("AI model")).toHaveValue("auto");
  await shot(page, "think-1-setup");
  await page.getByLabel(/rules allow AI assistance/).check();
  await page.getByRole("button", { name: /Start interview/ }).click();

  const toolbar = page.getByRole("toolbar", { name: "Live session controls" });
  await expect(toolbar).toBeVisible();
  await toolbar.getByRole("button", { name: "Analyze" }).click();

  // Think mode: the question shows at once, with a clock, while the model reasons.
  await expect(page.locator(".iwd-question")).toHaveText("TypeError in UserCard.tsx");
  await expect(page.locator(".iwd-think")).toContainText("Thinking");
  await expect(page.locator(".iwd-kind")).toHaveText("Debug");
  await expect(page.locator(".iwd-thinking-note")).toContainText("Reading the error, the stack trace and your code");
  await shot(page, "think-2-thinking");

  await expect(page.locator(".iwd-answer-body")).toContainText("give users a default value", { timeout: 15000 });
  await expect(page.locator(".iwd-think")).toContainText("Thought for");
  await expect(page.locator(".iwd-answer-body ol[start='2']")).toContainText("Restart the dev server");
  await expect(page.getByRole("button", { name: "Explain the cause" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Still broken?" })).toBeVisible();
  await shot(page, "think-3-answer");
  await page.locator(".iwd-answer-body").evaluate(body => body.scrollTo(0, body.scrollHeight));
  await expect(page.locator(".iwd-answer-body")).toContainText("the console has no TypeError");
  await shot(page, "think-4-answer-end");

  // The first look sent the repository's map; Think mode added the code around the line the error names.
  expect(analyses).toHaveLength(2);
  expect(String(analyses[0].repo_map)).toContain("src/components/ UserCard.tsx");
  expect(analyses[1]).toMatchObject({ think: { kind: "debug", question: "TypeError in UserCard.tsx" }, project_notes: "Next.js shop. Bug: users undefined in UserCard." });
  const code = analyses[1].repo_code as Array<{ path: string; text: string }>;
  expect(code[0].path).toBe("src/components/UserCard.tsx");
  expect(code[0].text).toContain("42|   return users.map");
  expect(errors).toEqual([]);
});

test("desktop Chat: a typed message goes with the attached screen, a guessed line is flagged, and hidden tests are checked again", async ({ page }) => {
  test.setTimeout(60000);
  const errors: string[] = [];
  page.on("pageerror", error => errors.push(error.message));
  const analyses = await desktopApp(page);
  await page.goto("/desktop");
  await page.getByRole("button", { name: /Free session/ }).click();
  await page.getByLabel(/rules allow AI assistance/).check();
  await page.getByRole("button", { name: /Start interview/ }).click();
  const toolbar = page.getByRole("toolbar", { name: "Live session controls" });
  await toolbar.getByRole("button", { name: "Chat" }).click();

  await page.getByRole("button", { name: "Attach your screen" }).click();
  await expect(page.getByPlaceholder("Ask about the attached screen…")).toBeVisible();
  await page.getByLabel("Type a question").fill("Create post gives 500 error, where is the bug?");
  await shot(page, "chat-1-attached");
  await page.getByRole("button", { name: "Send the message with the attached screens" }).click();

  await expect(page.locator(".iwd-question")).toHaveText("Create post fails with 500");
  await expect(page.locator(".iwd-unverified")).toContainText("const post = new Post(req.body);");
  await expect(page.locator(".iwd-next-capture")).toBeVisible();
  await page.locator(".iwd-answer-body").evaluate(body => body.scrollTo(0, body.scrollHeight));
  await shot(page, "chat-2-flagged");
  expect(analyses[0]).toMatchObject({ note: "Create post gives 500 error, where is the bug?" });
  expect(analyses[0]).not.toHaveProperty("think");

  // "Still broken?" looks at the screen as it is now, in Think mode, with the code seen so far.
  await page.getByRole("button", { name: "Still broken?" }).click();
  await expect(page.locator(".iwd-think")).toContainText("Thought for", { timeout: 15000 });
  expect(analyses[1]).toMatchObject({ think: { kind: "debug" }, seen_code: [expect.objectContaining({ start: 83 })] });
  expect(String(analyses[1].note)).toContain("still broken");

  // A coding problem from the screen, then "Hidden tests fail?" looks at the same screen again in Think mode.
  await toolbar.getByRole("button", { name: "Analyze" }).click();
  await expect(page.locator(".iwd-question")).toHaveText("Two sum");
  await page.getByRole("button", { name: "Hidden tests fail?" }).click();
  await expect(page.locator(".iwd-answer-body")).toContainText("fixed input reading");
  await expect(page.locator(".iwd-think")).toContainText("Thought for");
  const last = analyses.at(-1)!;
  expect(last).toMatchObject({ think: { kind: "coding_problem" } });
  expect(String(last.note)).toContain("hidden test cases");
  // The code seen in the first screenshot goes along.
  expect(last.seen_code).toEqual([expect.objectContaining({ path: "src/controllers/postController.js", start: 83 })]);
  expect(errors).toEqual([]);
});
