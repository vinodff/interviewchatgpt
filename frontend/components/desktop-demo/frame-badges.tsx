"use client";
import { EyeOff, MonitorOff, Zap, type LucideIcon } from "lucide-react";

/**
 * Feature notes pinned on the bottom edge of the call's frame, each on its own side of the comparison
 * line, so they never cover the call or the answer. They slide out of their icons as the session shows
 * what they mean: "Instant answers" as each answer appears, the other two once the first is complete.
 * Drawn in canvas pixels, so the layout holds at every preview size.
 */
type Kind = "share" | "answers" | "private";
type Badge = { kind: Kind; side: "them" | "you"; icon: LucideIcon; label: string };

const BADGES: readonly Badge[] = [
  { kind: "share", side: "them", icon: MonitorOff, label: "Invisible on screen share" },
  { kind: "answers", side: "you", icon: Zap, label: "Instant answers" },
  { kind: "private", side: "you", icon: EyeOff, label: "Only you can see it" },
];

type Props = {
  /** The newest answer's id: each new answer slides "Instant answers" out again. Null before the first. */
  latestAnswer: string | null;
  /** The first answer is complete: the other two notes slide out and stay. */
  answered: boolean;
};

export function FrameBadges({ latestAnswer, answered }: Props) {
  const open: Record<Kind, boolean> = { share: answered, answers: latestAnswer !== null, private: answered };
  return <>
    {(["them", "you"] as const).map(side => <div key={side} className={`dw-badges dw-badges-${side}`} aria-hidden="true">
      {BADGES.filter(badge => badge.side === side).map(({ kind, icon: Icon, label }) =>
        // A new key per answer remounts "Instant answers", so it slides out (and pulses) again each time.
        <span key={kind === "answers" ? `answers-${latestAnswer ?? "none"}` : kind} className={`dw-badge dw-badge-${kind} ${open[kind] ? "is-open" : ""}`}>
          <span className="dw-badge-text">{label}</span>
          <span className="dw-badge-icon"><Icon /></span>
          {kind === "answers" && latestAnswer !== null && <span className="dw-badge-pulse" />}
        </span>)}
    </div>)}
  </>;
}
