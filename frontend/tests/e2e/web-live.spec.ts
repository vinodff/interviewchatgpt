import { expect, test, type Page } from "@playwright/test";

const user = {
  id: "web-user", name: "Vinod Kumar", email: "vinod@example.test", plan: "pro", github_username: "",
  preferences: { session_type: "mcq" }, profile: {}, minute_limit: 180, minutes_used: 1,
};
const reply = "I would make the same tools available to everyone.";
const question = "How would you deal with unequal access?";
const consent = (page: Page) => page.locator(".iwd-start > .iwd-consent input");
const button = (page: Page, name: string) => page.getByRole("button", { name, exact: true });
const mode = (page: Page, name: string) => page.getByRole("radio", { name, exact: true });

type Capture = Window & { tracks: MediaStreamTrack[]; screenRequests: number };
async function audioStatus(page: Page) {
  return page.evaluate(() => {
    const browser = window as unknown as Capture;
    return { mics: browser.tracks.map(t => t.readyState), screens: browser.screenRequests };
  });
}

async function open(page: Page, { denied = false, ready = true, minutes = 1 } = {}) {
  await page.addInitScript(deny => {
    const browser = window as unknown as Capture;
    browser.tracks = [];
    browser.screenRequests = 0;
    navigator.mediaDevices.getDisplayMedia = async () => { browser.screenRequests++; throw Error("Unexpected screen sharing"); };
    navigator.mediaDevices.getUserMedia = async () => {
      if (deny) throw new DOMException("Permission denied", "NotAllowedError");
      const audio = new AudioContext();
      const stream = audio.createMediaStreamDestination().stream;
      browser.tracks.push(...stream.getAudioTracks());
      return stream;
    };
  }, denied);
  const requests: Record<string, Record<string, unknown>[]> = {};
  await page.route("**/api/**", async route => {
    const req = route.request();
    const path = new URL(req.url()).pathname.slice(4);
    if (req.method() === "POST") (requests[path] ??= []).push(req.postDataJSON() ?? {});
    const account = { ...user, minutes_used: minutes };
    // Intentionally return a server default even on opt-out. The browser must enforce consent too.
    const session = { id: "s-demo", status: "created", title: "Live", retention: true, created_at: new Date().toISOString(), metrics: {} };
    if (path === "/live/answer") return route.fulfill({
      contentType: "application/x-ndjson",
      body: JSON.stringify({ type: "complete", question, requests_answer: true, speaker_role: "interviewer", answer: reply, evidence: [], keywords: [] }) + "\n",
    });
    const json = path === "/auth/me" ? account
      : path === "/health" ? { ai_configured: ready }
      : path === "/live/speech-ticket" ? { token: "ek_test", expires_at: Date.now() + 60000 }
      : path === "/live/discussion" ? { answer: reply, topic: "Access" }
      : path === "/sessions" && req.method() === "POST" ? session
      : path.endsWith("/usage") ? { user: account }
      : path === "/sources" ? [{ id: "cv", name: "Resume.pdf", kind: "pdf", status: "ready" }]
      : path.endsWith("/stop") ? { ...session, status: "ended" } : [];
    await route.fulfill({ json });
  });
  let send: ((text: string) => void) | undefined;
  let id = 0;
  await page.routeWebSocket(/api\.openai\.com\/v1\/realtime/, socket => {
    socket.onMessage(() => undefined);
    socket.send(JSON.stringify({ type: "session.created", session: { type: "transcription" } }));
    send = transcript => socket.send(JSON.stringify({
      type: "conversation.item.input_audio_transcription.completed", item_id: "i" + ++id, content_index: 0, transcript,
    }));
  });
  await page.goto("/interview?view=live");
  await expect(mode(page, "Interview")).toHaveAttribute("aria-checked", "true");
  return { requests, say: (text: string) => { if (!send) throw Error("Microphone is not connected"); send(text); } };
}

test.use({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });

test("three touch-friendly choices, fresh consent and a local microphone check", async ({ page }) => {
  const { requests } = await open(page);
  const types = page.getByRole("radiogroup", { name: "Session type" });
  await expect(types.getByRole("radio")).toHaveText(["Interview", "Meeting", "Group Discussion"]);
  await expect(button(page, "Start live interview")).toBeDisabled();
  await expect(page.locator("#iwd-resume")).toHaveValue("cv");
  await consent(page).check();
  await mode(page, "Meeting").click();
  await expect(consent(page)).not.toBeChecked();
  await expect(button(page, "Start meeting")).toBeDisabled();
  expect(await audioStatus(page)).toEqual({ mics: [], screens: 0 });
  await button(page, "Test mic").click();
  await expect(page.getByRole("meter")).toHaveCount(1);
  await button(page, "Stop test").click();
  expect(await audioStatus(page)).toEqual({ mics: ["ended"], screens: 0 });
  expect(requests["/live/speech-ticket"]).toBeUndefined();
  expect(requests["/sessions"]).toBeUndefined();
  await page.setViewportSize({ width: 320, height: 740 });
  for (const name of ["Group Discussion", "Interview", "Meeting"]) {
    await mode(page, name).click();
    if (name === "Interview") await expect(page.locator("#iwd-resume")).toHaveValue("cv");
    const details = page.locator(".iwd-start .iwd-more > summary").first();
    await details.click();
    await expect(page.locator(".web-session")).not.toContainText(/MCQ test|Keyboard shortcuts|Code repository/);
    expect(await page.locator(".web-session-scroll").evaluate(el => el.scrollWidth <= el.clientWidth)).toBe(true);
    await details.click();
  }
});

for (const type of ["Interview", "Meeting", "Group Discussion"]) {
  test(type + " starts, answers and stops on one mic", async ({ page }) => {
    const { say, requests } = await open(page);
    await mode(page, type).click();
    if (type === "Meeting") await page.getByLabel("What’s this meeting about?").fill("Agree on access for all students.");
    const discussion = type === "Group Discussion";
    if (discussion) {
      await page.getByLabel("Candidate number").fill("4");
      await page.getByLabel("Spoken languages").selectOption("en-te");
    }
    await consent(page).check();
    await button(page, discussion ? "Start discussion" : type === "Meeting" ? "Start meeting" : "Start live interview").click();
    await expect(page.locator(".web-session-head [role=status]")).toHaveText("Live");
    expect(await audioStatus(page)).toEqual({ mics: ["live"], screens: 0 });
    await expect(page.locator(".web-session")).not.toContainText(/Add screen|Analyze|keyboard shortcuts/i);
    if (discussion) {
      say("కానీ అందరికీ ఆ టూల్స్ అందుబాటులో ఉండవు కదా.");
      await expect(page.locator(".iwd-caption")).toContainText("కానీ");
      say("Candidate four, " + question);
      await expect(page.getByText("Your turn", { exact: true })).toBeVisible();
      await expect(page.locator(".iwd-gd-draft")).toHaveText(reply);
      expect(requests["/live/speech-ticket"]).toEqual([{ languages: ["en", "te"] }]);
      expect(requests["/live/discussion"][0]).toMatchObject({ action: "reply", lines: [{ speaker: "room" }, { speaker: "room" }] });
      await button(page, "My turn").click();
      await expect.poll(() => requests["/live/discussion"].length).toBe(2);
    } else {
      say(question);
      await expect(page.locator(".iwd-answer-body")).toContainText(reply);
      expect(requests["/live/answer"][0]).toMatchObject({ preferences: {
        session_type: type.toLowerCase(), response_delivery: "natural",
        ...(type === "Meeting" ? { meeting_goal: "Agree on access for all students." } : {}),
      } });
      await button(page, "Chat").click();
      await expect(page.getByLabel("Type a question")).toBeVisible();
      await expect(page.getByLabel("Attach your screen")).toHaveCount(0);
      await button(page, "Transcript").click();
      await expect(page.getByLabel("Conversation transcript")).toContainText(question);
    }
    await page.setViewportSize({ width: 320, height: 720 });
    expect(await page.locator(".web-session-scroll").evaluate(el => el.scrollWidth <= el.clientWidth)).toBe(true);
    await page.getByTitle("Mute your microphone").click();
    await expect(page.getByTitle("Unmute your microphone")).toBeVisible();
    await button(page, "End session").click();
    await button(page, "Click again to end the session").click();
    await expect(page.getByRole("toolbar")).toHaveCount(0);
    await expect.poll(() => requests["/sessions/s-demo/stop"]?.length).toBe(1);
    expect(await audioStatus(page)).toEqual({ mics: ["ended"], screens: 0 });
    if (discussion) await expect(page.getByText(/Shared microphone/)).toBeVisible();
    else await expect(button(page, "Review last session")).toBeVisible();
  });
}

test("a backgrounded browser discussion releases the microphone and cancels pending handoffs", async ({ page }) => {
  const { say, requests } = await open(page);
  await mode(page, "Group Discussion").click();
  await consent(page).check();
  await button(page, "Start discussion").click();
  await expect(page.locator(".web-session-head [role=status]")).toHaveText("Live");
  say("Vinod, your thoughts?");
  await expect(page.getByText("Your turn", { exact: true })).toBeVisible();
  await page.evaluate(() => {
    Object.defineProperty(document, "hidden", { value: true });
    document.dispatchEvent(new Event("visibilitychange"));
  });
  await expect(page.locator(".web-session").getByRole("alert")).toContainText("background");
  await expect.poll(() => requests["/sessions/s-demo/stop"]?.length).toBe(1);
  expect(await audioStatus(page)).toEqual({ mics: ["ended"], screens: 0 });
  expect(requests["/live/discussion"]).toBeUndefined();
});

test("switching workspace pages keeps the session reachable and external End releases the mic", async ({ page }) => {
  const { requests } = await open(page);
  await consent(page).check();
  await button(page, "Start live interview").click();
  await expect(page.locator(".web-session-head [role=status]")).toHaveText("Live");
  await button(page, "Open navigation").click();
  await page.getByRole("button", { name: "My interviews", exact: true }).click();
  await expect(page.getByText("Live session still running.")).toBeVisible();
  await button(page, "Back to live").click();
  await expect(page.getByRole("toolbar")).toBeVisible();
  await button(page, "Open navigation").click();
  await page.getByRole("button", { name: "My interviews", exact: true }).click();
  await button(page, "End interview").click();
  await expect.poll(() => requests["/sessions/s-demo/stop"]?.length).toBe(1);
  expect(await audioStatus(page)).toEqual({ mics: ["ended"], screens: 0 });
});

test("manual discussion waits for My turn and respects disabled history", async ({ page }) => {
  const { say, requests } = await open(page);
  await mode(page, "Group Discussion").click();
  await page.getByLabel("Turn detection").selectOption("manual");
  await page.getByText("Timing and privacy").click();
  await page.getByLabel("Save prompts and suggestions").uncheck();
  await consent(page).check();
  await button(page, "Start discussion").click();
  await expect(page.locator(".web-session-head [role=status]")).toHaveText("Live");
  say("Vinod, what do you think?");
  await expect(page.locator(".iwd-caption")).toContainText("Vinod");
  await expect(page.getByText("Manual", { exact: true })).toBeVisible();
  expect(requests["/live/discussion"]).toBeUndefined();
  await button(page, "My turn").click();
  await expect(page.locator(".iwd-gd-draft")).toHaveText(reply);
  expect(requests["/sessions"][0]).toMatchObject({ retention: false, audio_mode: "microphone", consent: true });
  expect(requests["/sessions/s-demo/turn"]).toBeUndefined();
  await button(page, "End session").click();
  await button(page, "Click again to end the session").click();
  await expect(page.getByText("Discussion debrief")).toBeVisible();
});

test("denied microphone returns to setup with an explanation", async ({ page }) => {
  await open(page, { denied: true });
  await consent(page).check();
  await button(page, "Start live interview").click();
  await expect(page.locator(".web-session").getByRole("alert")).toContainText(/microphone|permission/i);
  await expect(button(page, "Start live interview")).toBeDisabled();
});

test("browsers without live audio show guidance before starting a session", async ({ page }) => {
  await page.addInitScript(() => { Object.defineProperty(window, "AudioWorkletNode", { value: undefined }); });
  const { requests } = await open(page);
  await consent(page).check();
  await expect(page.locator(".web-session").getByRole("alert")).toContainText("live microphone audio");
  await expect(button(page, "Start live interview")).toBeDisabled();
  expect(requests["/sessions"]).toBeUndefined();
});

for (const settings of [{ ready: false }, { minutes: 180 }]) {
  test("cannot start without service or minutes " + JSON.stringify(settings), async ({ page }) => {
    await open(page, settings);
    await consent(page).check();
    await expect(button(page, "Start live interview")).toBeDisabled();
    expect(await audioStatus(page)).toEqual({ mics: [], screens: 0 });
  });
}
