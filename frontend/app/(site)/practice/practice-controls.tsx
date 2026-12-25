"use client";

import { Link2, Pause, Play, RotateCcw } from "lucide-react";
import { useEffect, useState } from "react";

const round = 30_000;

export function PracticeControls({ label, link }: { label: string; link: string }) {
  const [remaining, setRemaining] = useState(round);
  const [deadline, setDeadline] = useState<number | null>(null);
  const [copy, setCopy] = useState<"idle" | "done" | "manual">("idle");

  useEffect(() => {
    if (deadline === null) return;
    const tick = window.setInterval(() => {
      const left = Math.max(0, deadline - Date.now());
      setRemaining(left);
      if (!left) setDeadline(null);
    }, 200);
    return () => window.clearInterval(tick);
  }, [deadline]);

  useEffect(() => {
    if (copy !== "done") return;
    const timeout = window.setTimeout(() => setCopy("idle"), 3000);
    return () => window.clearTimeout(timeout);
  }, [copy]);

  function toggle() {
    if (deadline !== null) {
      setRemaining(Math.max(0, deadline - Date.now()));
      setDeadline(null);
    } else {
      setRemaining(remaining || round);
      setDeadline(Date.now() + (remaining || round));
    }
  }

  async function copyLink() {
    try {
      await navigator.clipboard.writeText(link);
      setCopy("done");
    } catch {
      setCopy("manual");
    }
  }

  return <div className="rehearsal-controls" role="group" aria-label={label + " practice"}>
    <span role="timer" aria-label="Time remaining">0:{String(Math.ceil(remaining / 1000)).padStart(2, "0")}</span>
    <button type="button" onClick={toggle}>
      {deadline !== null ? <><Pause size={16} aria-hidden /> Pause</> :
        <><Play size={16} aria-hidden /> {remaining === round ? "Start timer" : remaining ? "Resume" : "Try again"}</>}
    </button>
    <button type="button" aria-label="Reset timer" onClick={() => { setDeadline(null); setRemaining(round); }}>
      <RotateCcw size={17} aria-hidden />
    </button>
    <button type="button" onClick={copyLink}>
      <Link2 size={18} aria-hidden /> {copy === "done" ? "Copied" : "Copy link"}
    </button>
    <span role="status">
      {!remaining && "Time’s up. "}
      {copy === "done" && "Exercise link copied."}
      {copy === "manual" && <>Copy this exercise link manually. <a href={link}>{link}</a></>}
    </span>
  </div>;
}
