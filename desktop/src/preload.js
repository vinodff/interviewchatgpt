"use strict";

// The only surface the page gets from the desktop app: window control (including click-through),
// screen capture for Analyze, a user-picked code folder for Repo mode, Google sign-in hand-off and shortcuts. No Node access reaches the page. The main process also
// checks that every call comes from InterviewWin's own pages before acting on it.
const { contextBridge, ipcRenderer } = require("electron");

let scrollClick = false;
let fullPageClick = false;
if (process.platform === "win32" && process.isMainFrame) {
  window.addEventListener("click", event => {
    if (event.isTrusted && event.target instanceof Element && event.target.closest("button[data-iw-active-page]")) {
      fullPageClick = true;
      setTimeout(() => { fullPageClick = false; }, 0);
    }
    if (event.isTrusted && event.target instanceof Element && event.target.closest("button[data-iw-scroll-start]")) {
      scrollClick = true;
      setTimeout(() => { scrollClick = false; }, 0);
    }
  }, true);
  // Resolve the actual control, including clicks on its icon or label. A button
  // opening an editor and a click inside that editor are separate interactions.
  const controls = [
    "button", "input", "textarea", "select", "a[href]", "label", "[contenteditable]",
    '[role="button"]', '[role="link"]', '[role="textbox"]', '[role="combobox"]',
  ].join(", ");
  const pointerInputs = new Set(["button", "submit", "reset", "image", "checkbox", "radio", "range"]);

  function needsActivation(target) {
    if (!(target instanceof Element)) return false;
    const closest = target.closest(controls);
    const control = closest instanceof HTMLLabelElement ? closest.control : closest;
    if (!control || control.matches('button, [role="button"]')) return false;
    if (control instanceof HTMLInputElement) return !pointerInputs.has(control.type);
    return control.isContentEditable || control.matches(
      'textarea, select, a[href], [role="link"], [role="textbox"], [role="combobox"]'
    );
  }

  window.addEventListener("pointerdown", (event) => {
    // Renderer focus can disagree with OS focus on first show. The main process
    // checks the native window state before activating it.
    if (!event.isTrusted || event.button !== 0 || !/^\/desktop\/?$/.test(location.pathname)) return;
    if (needsActivation(event.target)) ipcRenderer.send("win:activate-control");
  }, { passive: true });
}

function subscribe(channel, listener) {
  const handler = (_event, payload) => listener(payload);
  ipcRenderer.on(channel, handler);
  return () => ipcRenderer.removeListener(channel, handler);
}

// Capture just the locked window. Keep the video and the native source ID in
// the isolated preload world, and release the stream on every exit path.
let pageVideo;
function endPage() {
  const session = pageVideo;
  pageVideo = null;
  if (session) {
    clearTimeout(session.timer);
    session.stream?.getTracks().forEach(track => track.stop());
    session.video.srcObject = null;
    void ipcRenderer.invoke("screen:active-page", "stop").catch(() => {});
  }
}
window.addEventListener("pagehide", endPage);
async function startPage() {
  if (!fullPageClick || pageVideo) return false;
  fullPageClick = false;
  const session = { video: document.createElement("video"), timer: setTimeout(endPage, 90000) };
  pageVideo = session;
  try {
    const id = await ipcRenderer.invoke("screen:active-page", "begin");
    if (!id || session !== pageVideo) throw new Error();
    const stream = await navigator.mediaDevices.getUserMedia({
      audio: false, video: { mandatory: { chromeMediaSource: "desktop", chromeMediaSourceId: id, maxFrameRate: 12 } },
    });
    if (session !== pageVideo) { stream.getTracks().forEach(track => track.stop()); return false; }
    session.stream = stream;
    session.video.muted = true;
    session.video.srcObject = stream;
    await session.video.play();
    return pageVideo === session;
  } catch {
    if (session === pageVideo) endPage();
    return false;
  }
}
async function activeFrame() {
  const session = pageVideo;
  if (!session?.stream || session.stream.getVideoTracks()[0]?.readyState !== "live") return null;
  if (!await ipcRenderer.invoke("screen:active-page", "check") || session !== pageVideo) return null;
  const video = session.video;
  if (video.readyState < 2 || !video.videoWidth) return null;
  const canvas = document.createElement("canvas");
  const scale = Math.min(1, 1600 / video.videoWidth, 1920 / video.videoHeight);
  canvas.width = Math.round(video.videoWidth * scale);
  canvas.height = Math.round(video.videoHeight * scale);
  canvas.getContext("2d").drawImage(video, 0, 0, canvas.width, canvas.height);
  const image = canvas.toDataURL("image/jpeg", 0.91).split(",")[1];
  canvas.width = 0;
  if (!await ipcRenderer.invoke("screen:active-page", "check") || session !== pageVideo) return null;
  return { image, mime: "image/jpeg" };
}

contextBridge.exposeInMainWorld("iwDesktop", {
  layout: (layout) => ipcRenderer.invoke("win:layout", layout),
  minimize: () => ipcRenderer.invoke("win:minimize"),
  /** Move the window by a drag step (the minimized bubble is dragged this way). */
  moveBy: (dx, dy) => ipcRenderer.invoke("win:move-by", Number(dx), Number(dy)),
  close: () => ipcRenderer.invoke("win:close"),
  /** Resolves to { registered, unavailable } shortcut names while live, else null. */
  setLive: (on, options) => ipcRenderer.invoke("live:set", Boolean(on), { shortcuts: !(options && options.shortcuts === false) }),
  /** Resolves to whether clicks now pass through the window (only possible while live). */
  setClickThrough: (on) => ipcRenderer.invoke("win:click-through", Boolean(on)),
  onWindowState: (listener) => subscribe("window:state", listener),
  getWindowActivity: () => ipcRenderer.invoke("win:activity"),
  onWindowActivity: (listener) => subscribe("window:activity", listener),
  captureScreen: (continuous) => ipcRenderer.invoke("screen:capture", continuous === true),
  ...(process.platform === "win32" ? {
    startPage,
    activeFrame,
    pageStep: action => pageVideo && ["up", "down", "check"].includes(action)
      ? ipcRenderer.invoke("screen:active-page", action) : Promise.resolve(false),
    endPage,
  } : {}),
  pageWindows: () => ipcRenderer.invoke("screen:page-windows"),
  pageFrame: key => ipcRenderer.invoke("screen:page-frame", key),
  releasePage: () => ipcRenderer.invoke("screen:page-release"),
  ...(process.platform === "win32" ? { pageScroll(action) {
    if (action === "arm" && !scrollClick) return Promise.resolve(false);
    scrollClick = false;
    return ipcRenderer.invoke("screen:page-scroll", action);
  } } : {}),
  /** Repo mode: pick a code folder; resolves to its text files, null when cancelled, or { error }. */
  openRepo: () => ipcRenderer.invoke("repo:open"),
  /** Opens the proctored practice test in its own window (taskbar entry, no click-through, DevTools off). */
  openPracticeTest: () => ipcRenderer.invoke("practice-test:open"),
  openExternal: (url) => ipcRenderer.invoke("shell:open", String(url)),
  capabilities: () => ipcRenderer.invoke("app:capabilities"),
  retry: () => ipcRenderer.invoke("app:retry"),
  async signInWithGoogle() {
    const result = await ipcRenderer.invoke("auth:google");
    if (!result || !result.ok) throw new Error((result && result.message) || "Google sign-in couldn't start. Try again.");
  },
  /** Sign-in results. A session that finished before the page was listening is delivered on subscribe. */
  onAuth(listener) {
    const unsubscribe = subscribe("auth:event", (event) => {
      if (event && event.type === "session") ipcRenderer.invoke("auth:consumed").catch(() => {});
      listener(event);
    });
    ipcRenderer.invoke("auth:pending").then((event) => { if (event) listener(event); }).catch(() => {});
    return unsubscribe;
  },
  onShortcut: (listener) => subscribe("shortcut", listener),
});
