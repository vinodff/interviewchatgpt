"use strict";

// Windows integration check for the sandboxed preload. Real Chromium pointer
// input exercises closest(), nested icons and labels without a live account.
const { app, BrowserWindow, ipcMain } = require("electron");
const assert = require("node:assert/strict");
const path = require("node:path");
const { setTimeout: wait } = require("node:timers/promises");
const { activateWindow, watchKeyboardExit } = require("../src/window-activation");

const fixture = `<!doctype html><meta charset="utf-8">
  <meta http-equiv="Content-Security-Policy" content="default-src 'none'">
  <div class="iwd" data-mode="overlay">
    <div class="iwd-toolbar">
      <button class="iwd-tool-toggle" id="transcript">Transcript</button>
      <button id="chat">Chat</button>
      <button type="button" id="answer"><span id="icon">Answer</span></button>
      <button id="analyze">Analyze</button>
      <button id="attach">Add screen</button>
      <button id="menu" aria-haspopup="menu">Options</button>
      <button id="item" role="menuitemcheckbox">Option</button>
      <button id="end">End</button>
    </div>
    <div class="iwd-answer-bar">
      <button id="previous" aria-label="Previous answer">Prev</button>
      <button id="next" aria-label="Next answer">Next</button>
      <button id="hold" aria-pressed="false">Hold</button>
      <span class="iwd-text-size"><button><svg width="16" height="16"><rect id="size" width="16" height="16"/></svg></button></span>
      <label class="iwd-opacity"><input id="opacity" type="range"></label>
      <button id="collapse" aria-expanded="true">Collapse</button>
      <button id="clear">Clear answers</button>
    </div>
    <div class="iwd-answer-body" tabindex="0"><span id="text">Answer</span> <a id="link" href="#source">Source</a></div>
    <span id="resize" class="iwd-resize">Resize</span>
    <button class="iwd-mode-toggle" id="view">Full answer</button>
    <div class="iwd-chat" hidden>
      <input id="question">
      <button id="pad">On-screen keyboard</button>
      <button id="letter">A</button>
      <label for="question" id="type">Type</label>
      <button id="send">Send</button>
    </div>
  </div>
  <div class="iwd" data-mode="card">
    <label id="label" for="email">Email</label><input id="email">
    <div class="iwd-activity-actions"><button id="log" aria-expanded="false">Transitions</button></div>
    <button id="setup">Setup</button>
    <button id="submit" type="submit">Start</button>
    <input type="button" id="inputButton" value="Open">
    <span role="button" tabindex="0" id="custom">Expand</span>
    <label id="consent"><input id="check" type="checkbox">Check</label>
    <textarea id="notes"></textarea>
    <div id="editor" contenteditable="true">Edit</div>
  </div>
  <button id="portal">Popup action</button>
  <a id="actionLink" href="#details" role="button">Toggle details</a>
  <span id="outside">Background</span>`;

async function check() {
  assert.equal(process.platform, "win32", "Run this check on Windows");
  const win = new BrowserWindow({
    show: false, focusable: false, width: 720, height: 400, frame: false, skipTaskbar: true, type: "toolbar", alwaysOnTop: true,
    webPreferences: {
      partition: "focus-test", sandbox: true, contextIsolation: true,
      preload: path.resolve(__dirname, "../src/preload.js"),
    },
  });
  const page = win.webContents;
  let requests = 0;
  let testActivation = false;
  ipcMain.on("win:activate-control", () => {
    requests++;
    if (testActivation) activateWindow(win, { control: true });
  });
  watchKeyboardExit(win, () => true);
  // This in-memory session serves only the fixture. No network or credentials.
  page.session.protocol.handle("https", () => new Response(fixture, { headers: { "Content-Type": "text/html" } }));
  const painted = new Promise(resolve => win.once("ready-to-show", resolve));
  await win.loadURL("https://fixture.invalid/desktop");
  await painted;
  win.showInactive();
  await page.executeJavaScript(`(() => {
    const el = id => document.getElementById(id);
    el('chat').onclick = () => { document.querySelector('.iwd-chat').hidden = false; };
    el('letter').onclick = () => { el('question').value += "a"; };
  })()`);

  async function press(id, expected) {
    const before = requests;
    const point = await page.executeJavaScript(`(() => {
      const el = document.getElementById(${JSON.stringify(id)});
      const rect = el.getBoundingClientRect();
      window.pressed = null;
      window.addEventListener("pointerdown", e => {
        window.pressed = e.isTrusted && el.contains(e.target) ? "ok" : e.target.outerHTML.slice(0, 90);
      }, { once: true });
      return { x: Math.floor(rect.x + rect.width / 2), y: Math.floor(rect.y + rect.height / 2) };
    })()`);
    for (const type of ["mouseDown", "mouseUp"]) page.sendInputEvent({ type, ...point, button: "left", clickCount: 1 });
    for (let i = 0; i < 50 && !await page.executeJavaScript("window.pressed"); i++) await wait(20);
    assert.equal(await page.executeJavaScript("window.pressed"), "ok", "Missed " + id);
    assert.equal(requests - before, expected, "Activation requests for " + id);
  }
  // Use a separate, empty foreground window. No test account or live speech.
  const other = new BrowserWindow({ show: false, width: 360, height: 220, title: "Focus check" });
  await other.loadURL("about:blank");
  other.show();
  other.focus();
  for (let i = 0; i < 50 && !other.isFocused(); i++) await wait(20);
  assert.ok(other.isFocused(), "Second window must start active");
  let blurs = 0;
  other.on("blur", () => { blurs++; });
  testActivation = true;
  for (const id of ["chat", "pad", "letter", "send"]) {
    await press(id, 0);
    assert.ok(other.isFocused() && !win.isFocused(), id + " moved focus");
    assert.equal(blurs, 0, id + " briefly blurred the other window");
  }
  assert.equal(await page.executeJavaScript("document.getElementById('question').value"), "a");
  await press("type", 1);
  for (let i = 0; i < 50 && !win.isFocused(); i++) await wait(20);
  assert.ok(win.isFocused(), "Physical typing needs explicit activation");
  assert.equal(await page.executeJavaScript("document.activeElement.id"), "question");
  await page.insertText("b");
  assert.equal(await page.executeJavaScript("document.getElementById('question').value"), "ab");
  other.focus();
  for (let i = 0; i < 125 && (!other.isFocused() || win.isFocusable()); i++) await wait(20);
  await wait(200);
  assert.deepEqual({ other: other.isFocused(), overlay: win.isFocused(), focusable: win.isFocusable() },
    { other: true, overlay: false, focusable: false }, "Returning to the other window restores inactive clicks");
  await press("letter", 0);
  assert.ok(other.isFocused() && blurs === 1, "Only Type should blur the other window");
  testActivation = false;
  console.log("PASS Chat, on-screen input and Send kept the other window focused. Type activated the input.");
  for (const id of [
    "size", "opacity", "resize", "collapse", "text", "transcript", "log", "previous", "next", "hold", "view",
    "chat", "icon", "analyze", "attach", "menu", "item", "end", "clear", "setup", "submit", "inputButton", "custom", "check", "portal",
    "actionLink", "outside",
  ]) await press(id, 0);
  assert.equal(await page.executeJavaScript("document.getElementById('check').checked"), true);
  for (const id of ["question", "link", "email", "label", "notes", "editor"]) await press(id, 1);
  const before = requests;
  await page.executeJavaScript("document.getElementById('question').dispatchEvent(new PointerEvent('pointerdown', { bubbles: true }))");
  assert.equal(requests, before, "Synthetic pointer events must not activate the window");
  await page.executeJavaScript("history.replaceState(null, '', '/desktop/')");
  await press("icon", 0);
  await press("question", 1);
  await page.executeJavaScript("history.replaceState(null, '', '/other')");
  await press("question", 0);
  console.log("PASS Windows desktop pointer activation");
}

// The fixture needs hit testing only. Avoid a GPU process for a short-lived test.
app.disableHardwareAcceleration();
setTimeout(() => { console.error("Window focus check timed out"); app.exit(1); }, 30000).unref();
app.whenReady().then(check).then(() => app.quit(), error => {
  console.error(error);
  app.exit(1);
});
