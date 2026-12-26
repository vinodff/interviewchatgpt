"use strict";

// The renderer never supplies a handle, coordinates, a message or a wheel delta.
// Only the foreground window under the stationary pointer can receive scrolls.
function windowsWheel() {
  const ffi = require("koffi");
  const user = ffi.load("user32.dll");
  const point = ffi.struct({ x: "int32_t", y: "int32_t" });
  const hwnd = "uintptr_t";
  const getPoint = user.func("__stdcall", "GetCursorPos", "int", [ffi.out(ffi.pointer(point))]);
  const at = user.func("__stdcall", "WindowFromPoint", hwnd, [point]);
  const ancestor = user.func("__stdcall", "GetAncestor", hwnd, [hwnd, "uint32_t"]);
  const foreground = user.func("__stdcall", "GetForegroundWindow", hwnd, []);
  const post = user.func("__stdcall", "PostMessageW", "int", [hwnd, "uint32_t", "uintptr_t", "intptr_t"]);
  const key = user.func("__stdcall", "GetAsyncKeyState", "int16_t", ["int"]);
  return {
    target() {
      const p = {};
      if (!getPoint(p) || Math.abs(p.x) > 32767 || Math.abs(p.y) > 32767) return null;
      // Don't scroll while a mouse button, Escape, Ctrl, Shift or Alt is held.
      if ([1, 2, 4, 27, 16, 17, 18].some(code => key(code) < 0)) return null;
      const handle = at(p);
      const root = handle && ancestor(handle, 2);
      return root && root === foreground() ? { ...p, handle, root } : null;
    },
    down({ handle, x, y }) {
      const position = (y << 16) | (x & 0xffff);
      return !!post(handle, 0x020a, (-240 << 16) >>> 0, position); // WM_MOUSEWHEEL, two detents
    },
  };
}

function pageScroll(wheel, clock = Date.now) {
  let session;
  function stop() { session = null; return false; }
  function run(action, display, windowId) {
    const now = clock();
    if (action === "arm") {
      if (!windowId) return stop();
      session = { started: now, display, windowId, count: 0, target: null };
      return true;
    }
    if (!session || session.display !== display || now - session.started > 190000) return stop();
    const target = wheel.target();
    if (!target || session.windowId !== windowId || windowId.split(":")[1] !== String(target.root)) return stop();
    const locked = session.target;
    if (action === "lock" && !locked && now - session.started < 8000) {
      session.target = target;
      return true;
    }
    if (!locked || target.handle !== locked.handle || target.root !== locked.root ||
      Math.hypot(target.x - locked.x, target.y - locked.y) > 25) return stop();
    if (action === "check") return true;
    if (action !== "step" || session.count >= 48 || (session.count && now - session.last < 250)) return stop();
    session.count++;
    session.last = now;
    return wheel.down(target) || stop();
  }
  return { run, stop };
}
module.exports = { windowsWheel, pageScroll };
