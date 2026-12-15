import { describe, expect, it } from "vitest";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { PAGE_SHORTCUT_NAMES, parseShortcutStatus } from "@/lib/desktop-bridge";
import { SHORTCUT_GUIDE, SHORTCUTS, guideKeys, keyLabels, shortcutAvailability, shortcutFromKey, shortcutLabel } from "@/lib/desktop-shortcuts";
import { DesktopShortcutGuide } from "@/components/desktop/desktop-shortcuts-help";

const press = (key: string, mods: { ctrl?: boolean; meta?: boolean; shift?: boolean; alt?: boolean } = {}) =>
  ({ key, ctrlKey: Boolean(mods.ctrl), metaKey: Boolean(mods.meta), shiftKey: Boolean(mods.shift), altKey: Boolean(mods.alt) });

describe("shortcut catalog", () => {
  it("lists every page shortcut plus hide and click-through, once each", () => {
    const names = SHORTCUTS.map(shortcut => shortcut.name);
    expect(new Set(names).size).toBe(names.length);
    expect(names).toEqual(expect.arrayContaining([...PAGE_SHORTCUT_NAMES, "toggle-window", "click-through"]));
  });

  it("labels keys for Windows and macOS", () => {
    expect(shortcutLabel("analyze", "win32")).toBe("Ctrl+Alt+A");
    expect(shortcutLabel("analyze", "darwin")).toBe("⌘⌥A");
    expect(shortcutLabel("add-screen", "win32")).toBe("Ctrl+Alt+S");
    expect(keyLabels(["Mod", "Alt", "↓"], "darwin")).toEqual(["⌘", "⌥", "↓"]);
    expect(keyLabels(["Mod", "Shift", "Enter"], "web")).toEqual(["Ctrl", "Shift", "Enter"]);
    expect(keyLabels(["Mod", "Shift", "Enter"], "darwin")).toEqual(["⌘", "⇧", "↩"]);
  });
});

describe("shortcutFromKey (browser preview)", () => {
  it("maps the same keys as the desktop app", () => {
    expect(shortcutFromKey(press("g", { ctrl: true }))).toBe("glance");
    expect(shortcutFromKey(press("Enter", { ctrl: true, alt: true }))).toBe("answer");
    expect(shortcutFromKey(press("A", { meta: true, alt: true }))).toBe("analyze");
    expect(shortcutFromKey(press("s", { ctrl: true, alt: true }))).toBe("add-screen");
    expect(shortcutFromKey(press("ArrowDown", { ctrl: true, alt: true }))).toBe("scroll-down");
    expect(shortcutFromKey(press("ArrowLeft", { ctrl: true, alt: true }))).toBe("previous");
  });

  it("ignores ordinary typing and near-miss combinations", () => {
    expect(shortcutFromKey(press("g"))).toBeNull();
    expect(shortcutFromKey(press("Enter", { ctrl: true }))).toBeNull();
    expect(shortcutFromKey(press("ArrowLeft", { ctrl: true, shift: true }))).toBeNull();
    expect(shortcutFromKey(press("A", { ctrl: true, shift: true }))).toBeNull();
    expect(shortcutFromKey(press("ArrowUp", { ctrl: true, alt: true, shift: true }))).toBeNull();
    expect(shortcutFromKey(press("g", { ctrl: true, alt: true }))).toBeNull();
  });
});

describe("shortcut status from the app", () => {
  it("keeps only known names", () => {
    expect(parseShortcutStatus({ registered: ["answer", "rm -rf", 3], unavailable: ["analyze"] }, true)).toEqual({ registered: ["answer"], unavailable: ["analyze"] });
  });

  it("treats a desktop 1.1 app (no report) as Glance only, and ending as no status", () => {
    expect(parseShortcutStatus(undefined, true)).toEqual({ registered: ["glance"], unavailable: [] });
    expect(parseShortcutStatus({ registered: ["answer"] }, false)).toBeNull();
  });

  it("says whether each shortcut works this session", () => {
    const status = { registered: ["answer" as const], unavailable: ["analyze" as const] };
    expect(shortcutAvailability("answer", status)).toBe("on");
    expect(shortcutAvailability("analyze", status)).toBe("taken");
    expect(shortcutAvailability("next", status)).toBe("off");
    expect(shortcutAvailability("answer", null)).toBe("off");
  });
});

describe("the shortcut list on the start screen", () => {
  it("shows every shortcut with this computer's keys, pairs on one row", () => {
    const windows = renderToStaticMarkup(createElement(DesktopShortcutGuide, { platform: "win32", enabled: true, screenOnly: false, onEnable: () => undefined }));
    for (const row of SHORTCUT_GUIDE) expect(windows).toContain(row.label);
    expect(windows).toContain("<kbd>Ctrl</kbd><kbd>Alt</kbd><kbd>↑</kbd><span class=\"iwd-keys-or\" aria-label=\"or\">/</span><kbd>↓</kbd>");
    expect(windows).toContain("Add a screen part (up to 8)");
    expect(guideKeys(SHORTCUT_GUIDE[0], "darwin")).toEqual({ shared: ["⌘", "⌥"], last: ["↩"] });
    // Every shortcut the app registers is on the list.
    const listed = new Set(SHORTCUT_GUIDE.flatMap(row => row.names));
    for (const shortcut of SHORTCUTS) expect(listed.has(shortcut.name)).toBe(true);
  });

  it("drops Answer for an MCQ test, and dims what does not work while shortcuts are off", () => {
    const test = renderToStaticMarkup(createElement(DesktopShortcutGuide, { platform: "win32", enabled: false, screenOnly: true, onEnable: () => undefined }));
    expect(test).not.toContain("Answer the latest question");
    expect(test).toContain("Turn on");
    expect(test).toContain('<li class="is-off"><span class="iwd-keys"><kbd>Ctrl</kbd><kbd>Alt</kbd><kbd>A</kbd></span><span>Analyze your screen</span></li>');
    expect(test).toContain('<li class=""><span class="iwd-keys"><kbd>Ctrl</kbd><kbd>G</kbd></span><span>Glance or full answer</span></li>');
  });
});
