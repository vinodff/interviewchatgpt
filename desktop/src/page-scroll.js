"use strict";

// The renderer never supplies a handle, coordinates, a message or a wheel delta.
// For one-click capture the cursor is still on the toolbar. Hit-test the
// document's client area and bind both the wheel and the video to its HWND.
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
  const rect = ffi.struct({ left: "int32_t", top: "int32_t", right: "int32_t", bottom: "int32_t" });
  const bounds = user.func("__stdcall", "GetClientRect", "int", [hwnd, ffi.out(ffi.pointer(rect))]);
  const toScreen = user.func("__stdcall", "ClientToScreen", "int", [hwnd, ffi.inout(ffi.pointer(point))]);
  const title = user.func("__stdcall", "GetWindowTextW", "int", [hwnd, "void *", "int"]);
  const name = Buffer.alloc(4096);
  function active() {
    const root = foreground();
    if (!root || [1, 2, 4, 27, 16, 17, 18].some(code => key(code) < 0)) return null;
    const length = title(root, name, name.length / 2);
    if (!length) return null;
    return { root, name: name.toString("utf16le", 0, length * 2) };
  }
  return {
    active,
    documentPoint(root) {
      const r = {};
      if (!bounds(root, r) || r.right < 160 || r.bottom < 160) return null;
      for (const [dx, dy] of [[0.45, 0.72], [0.5, 0.56], [0.4, 0.86], [0.6, 0.46]]) {
        const p = { x: Math.round(r.right * dx), y: Math.round(r.bottom * dy) };
        if (!toScreen(root, p) || Math.abs(p.x) > 32767 || Math.abs(p.y) > 32767) continue;
        const handle = at(p);
        if (handle && ancestor(handle, 2) === root) return { ...p, root, handle };
      }
      return null;
    },
    target() {
      const p = {};
      if (!getPoint(p) || Math.abs(p.x) > 32767 || Math.abs(p.y) > 32767) return null;
      // Don't scroll while a mouse button, Escape, Ctrl, Shift or Alt is held.
      if ([1, 2, 4, 27, 16, 17, 18].some(code => key(code) < 0)) return null;
      const handle = at(p);
      const root = handle && ancestor(handle, 2);
      return root && root === foreground() ? { ...p, handle, root } : null;
    },
    down({ handle, x, y }, delta = -240) {
      const position = (y << 16) | (x & 0xffff);
      return !!post(handle, 0x020a, (delta << 16) >>> 0, position);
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
function activePage(wheel, clock = Date.now) {
  let locked;
  function stop() { locked = null; return false; }
  function begin(excluded, sameDisplay) {
    stop();
    const current = wheel.active();
    if (!current || String(current.root) === String(excluded)) return null;
    const p = wheel.documentPoint(current.root);
    if (!p || !sameDisplay(p)) return null;
    locked = { ...current, started: clock(), steps: 0, last: null, direction: "up", sameDisplay };
    return "window:" + current.root + ":0";
  }
  function run(action) {
    const current = wheel.active();
    const now = clock();
    if (!locked || !current || current.root !== locked.root || current.name !== locked.name ||
        now - locked.started > 90000) return stop();
    if (action === "check") return true;
    if (action !== "up" && action !== "down") return stop();
    if (action === "up" && locked.direction === "down") return stop();
    const p = wheel.documentPoint(current.root);
    if (!p || p.root !== locked.root || !locked.sameDisplay(p) || locked.steps >= 64 ||
        (locked.last !== null && now - locked.last < 180)) return stop();
    locked.steps++;
    locked.direction = action;
    locked.last = now;
    return wheel.down(p, action === "up" ? 2400 : -360) || stop();
  }
  return { begin, run, stop };
}
module.exports = { windowsWheel, pageScroll, activePage };
