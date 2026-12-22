"use strict";

// The practice-test window's only bridge: native, main-process-level focus/blur/minimize/restore and
// fullscreen signals. DevTools is disabled in this window (see practice-test-window.js), so there is
// no console the page's own script could use to spoof document.hasFocus()/visibilityState/
// fullscreenElement — this channel reports what the window manager actually saw, independent of it.
const { contextBridge, ipcRenderer } = require("electron");

contextBridge.exposeInMainWorld("iwProctor", {
  onNativeSignal(listener) {
    const handler = (_event, signal) => listener(signal);
    ipcRenderer.on("proctor:native-signal", handler);
    return () => ipcRenderer.removeListener("proctor:native-signal", handler);
  },
});
