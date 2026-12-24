"use client";
import { useState, type RefObject } from "react";
import { api, messageOf, post } from "@/lib/api";
import { discussionActions, type Cue, type DiscussionAction, type DiscussionResult, type DiscussionReview } from "@/lib/discussion";
import type { DesktopLive } from "./use-desktop-live";

const hints: Record<Cue, string> = {
  Listening: "Following the discussion. Choose My turn to join in.",
  "Up next": "Someone else goes first. Wait for the handoff.",
  "Open floor": "Everyone’s invited. Pick a way to join in.",
  "Your turn": "You were invited to speak.",
  Manual: "Choose My turn when you’re ready.",
  "Confirm turn": "Shared mic · confirm with My turn.",
  "Check name": "Unclear who was asked. Choose My turn if it was you.",
  Hold: "Someone jumped in. Resume when there’s space.",
  Speaking: "Keeping your place while you speak.",
};

export function DiscussionCard({ live, shortcut, bodyRef }: {
  live: DesktopLive; shortcut: string; bodyRef: RefObject<HTMLDivElement | null>;
}) {
  const v = live.discussion;
  const [copied, setCopied] = useState("");
  if (!v) return null;
  const actions = Object.keys(discussionActions) as DiscussionAction[];
  return <section className="iwd-discussion" aria-label="Group Discussion">
    <div className="iwd-gd-top">
      <strong data-cue={v.cue} role="status">{v.cue}</strong>
      <span>{v.topic || "Following the topic"}</span>
      <button type="button" onClick={() => live.discuss?.("dismiss")}>Dismiss</button>
    </div>
    <div className="iwd-gd-content" ref={bodyRef} aria-live="polite">
      <p>{v.busy ? "Preparing a private suggestion…" : v.detail || hints[v.cue]}</p>
      {v.draft && <div className="iwd-gd-draft">{v.draft}</div>}
    </div>
    <div className="iwd-gd-actions">
      {(v.cue === "Up next" || v.cue === "Hold") && <button type="button" disabled={v.busy} onClick={() => live.discuss?.("reply")}>Prepare privately</button>}
      {actions.filter(action => action !== "reply" && (action !== "shorter" || v.draft)).map(action =>
        <button type="button" key={action} disabled={v.busy} aria-pressed={!!v.draft && action === v.action} onClick={() => live.discuss?.(action)}>{discussionActions[action]}</button>)}
    </div>
    <div className="iwd-gd-foot">
      <details><summary>Transcript</summary>
        {live.state.transcripts.map(line => <p key={line.id}><b>{line.role === "user" ? "You" : v.shared ? "Room" : "Group"}</b> {line.text}</p>)}
      </details>
      <span>Private text only{shortcut && " · My turn " + shortcut}</span>
      {v.draft && <button type="button" onClick={() => void navigator.clipboard.writeText(v.draft).then(() => setCopied(v.draft), () => setCopied("failed"))}>{copied === v.draft ? "Copied" : copied === "failed" ? "Retry copy" : "Copy answer"}</button>}
    </div>
  </section>;
}

export function DiscussionDebrief({ review, language, onBack, backLabel = "Back to home" }: { review: DiscussionReview; language: string; onBack(): void; backLabel?: string }) {
  const [coaching, setCoaching] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  async function getFeedback() {
    setBusy(true); setError("");
    try {
      const result = await api<DiscussionResult>("/live/discussion", post({
        action: "review", topic: review.topic, lines: review.lines, language,
      }));
      setCoaching(result.answer);
    } catch (e) { setError(messageOf(e)); }
    finally { setBusy(false); }
  }
  return <section className="iwd-body iwd-start iwd-gd-review">
    <h2>Discussion debrief</h2>
    {review.topic && <p>{review.topic}</p>}
    {review.shared ? <p>Shared microphone. Personal speaking time and participation can’t be attributed reliably.</p> :
      <>
        <div className="iwd-grid iwd-gd-metrics">
          <span><b>{review.turns}</b> Speaking turns</span>
          <span><b>~{review.seconds}s</b> Speaking time</span>
          <span><b>{review.missed}</b> Unanswered invitations</span>
          <span><b>{review.interruptions}</b> Interrupted handoffs</span>
        </div>
        <p className="iwd-hint">Estimates from your mic and detected handoffs. Drafts don’t count as speech.</p>
      </>}
    {coaching ? <p className="iwd-gd-coaching">{coaching}</p> :
      <button type="button" className="iwd-btn iwd-btn-primary" disabled={busy} onClick={() => void getFeedback()}>
        {busy ? "Reviewing…" : review.shared || !review.turns ? "Suggest an entry point" : "Review my contributions"}
      </button>}
    {error && <p role="alert">{error}</p>}
    <details className="iwd-more"><summary>Discussion highlights</summary>
      {review.lines.map((line, i) => <p key={i}><b>{line.speaker === "you" ? "You" : review.shared ? "Room" : "Group"}</b> {line.text}</p>)}
    </details>
    <button type="button" className="iwd-btn iwd-btn-ghost" onClick={onBack}>{backLabel}</button>
  </section>;
}
