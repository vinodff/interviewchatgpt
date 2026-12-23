// Drives real Chrome windows against /activity-test and checks that window_blur, window_focus, tab_hidden and
// tab_visible are each recorded exactly once per transition. Raw CDP is used because Playwright emulates focus,
// so pages it controls never see a real blur. Opens visible windows: leave the mouse and keyboard alone.
// Usage: node scripts/presence-events-live.mjs [pageUrl] [outputFile]   (CHROME_PATH overrides the browser)
import { spawn } from "node:child_process";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { setTimeout as sleep } from "node:timers/promises";

const PAGE_URL = process.argv[2] ?? "http://127.0.0.1:3001/activity-test";
const OUTPUT = process.argv[3];
const CHROME = process.env.CHROME_PATH ?? "C:/Program Files/Google/Chrome/Application/chrome.exe";
const SETTLE_MS = 1500;
const START_TIMEOUT_MS = 30_000;
const SIGNALS = ["window_blur", "window_focus", "tab_hidden", "tab_visible"];

async function waitFor(read, label) {
  const deadline = Date.now() + START_TIMEOUT_MS;
  while (Date.now() < deadline) {
    const value = await read().catch(() => null);
    if (value) return value;
    await sleep(200);
  }
  throw new Error(`Timed out waiting for ${label}`);
}

async function connect(url) {
  const socket = new WebSocket(url);
  await new Promise((resolve, reject) => { socket.onopen = resolve; socket.onerror = () => reject(new Error("CDP connection failed")); });
  const pending = new Map();
  let nextId = 0;
  socket.onmessage = ({ data }) => {
    const { id, result, error } = JSON.parse(data);
    const call = pending.get(id);
    if (!call) return;
    pending.delete(id);
    if (error) call.reject(new Error(error.message)); else call.resolve(result);
  };
  const send = (method, params = {}, sessionId) => new Promise((resolve, reject) => {
    nextId += 1;
    pending.set(nextId, { resolve, reject });
    socket.send(JSON.stringify({ id: nextId, method, params, sessionId }));
  });
  return { send, close: () => socket.close() };
}

async function run(profile) {
  const chrome = spawn(CHROME, [
    `--user-data-dir=${profile}`, "--remote-debugging-port=0", "--no-first-run", "--no-default-browser-check",
    // Test-browser only: other apps covering this window would otherwise add real but unrelated hidden/visible pairs.
    "--disable-features=CalculateNativeWinOcclusion",
    "--window-position=0,0", "--window-size=640,700", PAGE_URL,
  ], { stdio: "ignore" });
  const exited = new Promise(resolve => { chrome.once("exit", resolve); });
  const failed = new Promise((_, reject) => { chrome.once("error", reject); });
  let cdp;
  try {
    const [port, wsPath] = await Promise.race([failed, waitFor(async () => {
      const lines = (await readFile(path.join(profile, "DevToolsActivePort"), "utf8")).trim().split("\n");
      return lines.length === 2 ? lines : null;
    }, "Chrome")]);
    cdp = await connect(`ws://127.0.0.1:${port}${wsPath}`);
    return await runSteps(cdp);
  } finally {
    if (cdp) { await cdp.send("Browser.close").catch(() => undefined); cdp.close(); } else chrome.kill();
    await Promise.race([exited, sleep(5000)]);
  }
}

async function runSteps({ send }) {
  const target = await waitFor(async () => (await send("Target.getTargets")).targetInfos.find(info => info.type === "page" && info.url === PAGE_URL), "the test page");
  const page = target.targetId;
  const { sessionId } = await send("Target.attachToTarget", { targetId: page, flatten: true });
  const evaluate = async expression => {
    const { result, exceptionDetails } = await send("Runtime.evaluate", { expression, returnByValue: true }, sessionId);
    if (exceptionDetails) throw new Error(exceptionDetails.text);
    return result.value;
  };
  const counts = () => evaluate(`(() => { const cells = [...document.querySelectorAll("[data-signal]")];
    return cells.length ? Object.fromEntries(cells.map(cell => [cell.dataset.signal, Number(cell.textContent)])) : null; })()`);
  await waitFor(counts, "signal counters");
  await send("Target.activateTarget", { targetId: page });
  await sleep(SETTLE_MS);
  if (!await evaluate("document.hasFocus()")) throw new Error("Chrome did not get OS focus; click its window and rerun.");
  // Independent record of the raw DOM events, to compare with what the app stored.
  await evaluate(`window.__raw = []; for (const type of ["blur", "focus"]) window.addEventListener(type, () => window.__raw.push("window_" + type));
    document.addEventListener("visibilitychange", () => window.__raw.push("tab_" + document.visibilityState)); true`);

  const { windowId } = await send("Browser.getWindowForTarget", { targetId: page });
  const activate = targetId => send("Target.activateTarget", { targetId });
  let otherWindow;
  let otherTab;
  const steps = [
    ["Focus a second window beside the page", ["window_blur"], async () => {
      otherWindow = (await send("Target.createTarget", { url: "about:blank", newWindow: true, left: 700, top: 0, width: 500, height: 500 })).targetId;
      // createTarget may ignore the position. Keep the windows side by side.
      const other = await send("Browser.getWindowForTarget", { targetId: otherWindow });
      await send("Browser.setWindowBounds", { windowId: other.windowId, bounds: { left: 700, top: 0, width: 500, height: 500 } });
    }],
    ["Return to the test page window", ["window_focus"], () => activate(page)],
    ["Close the unfocused second window", [], () => send("Target.closeTarget", { targetId: otherWindow })],
    ["Switch to another tab", ["window_blur", "tab_hidden"], async () => { otherTab = (await send("Target.createTarget", { url: "about:blank" })).targetId; }],
    ["Switch back to the test tab", ["window_focus", "tab_visible"], () => activate(page)],
    ["Close the background tab", [], () => send("Target.closeTarget", { targetId: otherTab })],
    ["Minimize the window", ["window_blur", "tab_hidden"], () => send("Browser.setWindowBounds", { windowId, bounds: { windowState: "minimized" } })],
    ["Restore the window", ["window_focus", "tab_visible"], async () => {
      await send("Browser.setWindowBounds", { windowId, bounds: { windowState: "normal" } });
      await activate(page);
    }],
  ];

  const results = [];
  // Each step starts from the previous step's totals, so an event arriving between steps is still counted.
  let before = await counts();
  let rawSeen = 0;
  for (const [name, expected, act] of steps) {
    await act();
    await sleep(SETTLE_MS);
    const after = await counts();
    const allRaw = await evaluate("window.__raw");
    const raw = allRaw.slice(rawSeen);
    const recorded = SIGNALS.flatMap(signal => Array(after[signal] - before[signal]).fill(signal));
    const same = (a, b) => [...a].sort().join() === [...b].sort().join();
    // A step that differs from the plan while the page still matches the DOM means something else took focus.
    const outcome = !same(raw, recorded) ? "FAIL: page and DOM differ" : same(expected, recorded) ? "pass" : "FAIL: unexpected transition (desktop in use?)";
    results.push({ name, expected, raw, recorded, outcome });
    before = after;
    rawSeen = allRaw.length;
  }
  return results;
}

const profile = await mkdtemp(path.join(tmpdir(), "presence-events-"));
try {
  const results = await run(profile);
  const list = signals => signals.length ? signals.join(", ") : "none";
  const report = [
    "| Step | Expected | Raw DOM events | Recorded by the page | Result |", "| --- | --- | --- | --- | --- |",
    ...results.map(row => `| ${row.name} | ${list(row.expected)} | ${list(row.raw)} | ${list(row.recorded)} | ${row.outcome} |`),
  ].join("\n");
  process.stdout.write(`${report}\n`);
  if (OUTPUT) await writeFile(OUTPUT, `# Live presence event run\n\n${new Date().toISOString()} · ${PAGE_URL}\n\n${report}\n`);
  if (results.some(row => row.outcome !== "pass")) process.exitCode = 1;
} finally {
  await rm(profile, { recursive: true, force: true, maxRetries: 10, retryDelay: 300 }).catch(error => process.stderr.write(`Could not remove ${profile}: ${error.message}\n`));
}
