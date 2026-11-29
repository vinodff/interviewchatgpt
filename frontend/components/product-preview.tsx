"use client";
import { useId, useRef, useState, type KeyboardEvent } from "react";
import { Monitor, Smartphone, type LucideIcon } from "lucide-react";
import { DesktopDemo } from "@/components/desktop-demo/desktop-demo";
import { MobileDemo } from "@/components/mobile-demo/mobile-demo";
import "./product-preview.css";

/**
 * The home page's live preview with a Desktop / Mobile switch above it: the desktop app over a
 * video call, or the web app on a phone beside a laptop call. Only the shown preview is mounted.
 */
type Mode = "desktop" | "mobile";
const MODES: readonly { mode: Mode; label: string; icon: LucideIcon; title: string }[] = [
  { mode: "desktop", label: "Desktop", icon: Monitor, title: "THE DESKTOP APP · LIVE PREVIEW" },
  { mode: "mobile", label: "Mobile", icon: Smartphone, title: "ON YOUR PHONE · LIVE PREVIEW" },
];
const KEYS: Readonly<Record<string, (index: number) => number>> = {
  ArrowRight: index => (index + 1) % MODES.length,
  ArrowLeft: index => (index - 1 + MODES.length) % MODES.length,
  Home: () => 0,
  End: () => MODES.length - 1,
};

export function ProductPreview() {
  const [mode, setMode] = useState<Mode>("desktop");
  const tabs = useRef<Partial<Record<Mode, HTMLButtonElement | null>>>({});
  const id = useId();
  const current = MODES.find(item => item.mode === mode) ?? MODES[0];

  function onKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    const move = KEYS[event.key];
    if (!move) return;
    event.preventDefault();
    const next = MODES[move(MODES.findIndex(item => item.mode === mode))].mode;
    setMode(next);
    tabs.current[next]?.focus();
  }

  return <div id="product-preview" className="pp">
    <div className="home-stage-label pp-label">
      <span>{current.title}</span>
      <div className="pp-switch" role="tablist" aria-label="Preview the app on" onKeyDown={onKeyDown}>
        {MODES.map(({ mode: value, label, icon: Icon }) => <button key={value} ref={element => { tabs.current[value] = element; }}
          type="button" role="tab" id={`${id}-${value}`} aria-selected={mode === value} aria-controls={`${id}-panel`} tabIndex={mode === value ? 0 : -1}
          className="pp-tab" onClick={() => setMode(value)}>
          <Icon size={15} aria-hidden="true" />{label}
        </button>)}
      </div>
    </div>
    <div role="tabpanel" id={`${id}-panel`} aria-labelledby={`${id}-${mode}`}>
      {mode === "desktop" ? <DesktopDemo /> : <MobileDemo />}
    </div>
  </div>;
}
