"use client";
import { useCallback, useEffect, useState } from "react";
import { ArrowLeft, Check, Copy, Loader2, Mail, RefreshCw, Trash2 } from "lucide-react";
import { api, messageOf, post } from "@/lib/api";
import { deleteStoredSession } from "@/lib/browser-storage";
import { debriefMarkdown, parseDebrief, type Debrief, type DebriefSource } from "@/lib/debrief";
import { Notice } from "./desktop-ui";

type Props = {
  source: DebriefSource;
  onBack: () => void;
  /** The saved session was deleted: the caller drops it from its lists. */
  onDeleted: (sessionId: string) => void;
};

/** After a session: what was covered, what to prepare, questions to practise, and a thank-you email. */
export function DesktopDebrief({ source, onBack, onDeleted }: Props) {
  const [debrief, setDebrief] = useState<Debrief | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [copied, setCopied] = useState<"all" | "email" | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const title = source.request.title || "Your session";

  const load = useCallback(async (signal?: AbortSignal) => {
    setLoading(true); setError("");
    try {
      const reply = await api<{ debrief?: unknown }>("/live/debrief", { ...post(source.request), signal });
      const parsed = parseDebrief(reply.debrief);
      if (!parsed) throw new Error("The debrief didn’t come back. Try again.");
      setDebrief(parsed);
    } catch (caught) { if (!signal?.aborted) setError(messageOf(caught)); }
    finally { if (!signal?.aborted) setLoading(false); }
  }, [source.request]);

  useEffect(() => {
    const request = new AbortController();
    // Loading starts the network request; its result arrives asynchronously.
    const timer = setTimeout(() => { void load(request.signal); }, 0);
    return () => { clearTimeout(timer); request.abort(); };
  }, [load]);
  useEffect(() => { if (!copied) return; const timer = setTimeout(() => setCopied(null), 1500); return () => clearTimeout(timer); }, [copied]);

  async function copy(kind: "all" | "email") {
    if (!debrief) return;
    try { await navigator.clipboard.writeText(kind === "all" ? debriefMarkdown(debrief, title) : debrief.thank_you_email); setCopied(kind); }
    catch { setError("Couldn’t copy. Try again."); }
  }
  async function remove() {
    const id = source.sessionId;
    if (!id) return;
    setDeleting(true); setError("");
    try {
      await api(`/sessions/${encodeURIComponent(id)}`, { method: "DELETE" });
      try { deleteStoredSession(id); } catch { /* The device copy may not exist. */ }
      onDeleted(id);
    } catch (caught) { setError(messageOf(caught)); setDeleting(false); setConfirmDelete(false); }
  }

  const heardCandidate = source.request.candidate_lines.length > 0;

  return <div className="iwd-body">
    <div className="iwd-label-row">
      <button type="button" className="iwd-btn iwd-btn-ghost iwd-small" onClick={onBack}><ArrowLeft size={14} aria-hidden="true" /> Back</button>
      <span className="iwd-spacer" />
      {debrief && <button type="button" className="iwd-btn iwd-btn-ghost iwd-small" onClick={() => { void copy("all"); }}>{copied === "all" ? <Check size={13} aria-hidden="true" /> : <Copy size={13} aria-hidden="true" />}{copied === "all" ? "Copied" : "Copy"}</button>}
    </div>
    <h2 className="iwd-past-title">Debrief: {title}</h2>
    {loading && <div className="iwd-center"><Loader2 size={20} className="iwd-spin" aria-hidden="true" /><p className="iwd-muted">Writing your debrief from {source.request.items.length} question{source.request.items.length === 1 ? "" : "s"}…</p></div>}
    {error && <Notice tone="error" onDismiss={() => setError("")}>{error}</Notice>}
    {!loading && !debrief && <button type="button" className="iwd-btn iwd-btn-ghost" onClick={() => { void load(); }}><RefreshCw size={14} aria-hidden="true" /> Try again</button>}
    {debrief && <div className="iwd-scroll iwd-debrief">
      <p>{debrief.summary}</p>
      {debrief.topics.length > 0 && <div className="iwd-topics">{debrief.topics.map(topic => <span key={topic}>{topic}</span>)}</div>}
      {heardCandidate ? <>
        {debrief.went_well.length > 0 && <section><h3>What went well</h3><ul>{debrief.went_well.map(item => <li key={item}>{item}</li>)}</ul></section>}
        {debrief.to_fix.length > 0 && <section><h3>What to fix</h3><ul>{debrief.to_fix.map(item => <li key={item}>{item}</li>)}</ul></section>}
      </> : <p className="iwd-muted iwd-small-text">Feedback on how you answered needs your own words in the transcript, and they weren’t picked up this time.</p>}
      {debrief.to_prepare.length > 0 && <section><h3>Prepare next</h3><ul>{debrief.to_prepare.map(item => <li key={item}>{item}</li>)}</ul></section>}
      {debrief.practice.length > 0 && <section><h3>Likely next questions</h3><ul>{debrief.practice.map(item => <li key={item}>{item}</li>)}</ul></section>}
      {debrief.thank_you_email && <section>
        <div className="iwd-label-row"><h3><Mail size={13} aria-hidden="true" /> Thank-you email</h3><span className="iwd-spacer" />
          <button type="button" className="iwd-btn iwd-btn-ghost iwd-small" onClick={() => { void copy("email"); }}>{copied === "email" ? <Check size={13} aria-hidden="true" /> : <Copy size={13} aria-hidden="true" />}{copied === "email" ? "Copied" : "Copy email"}</button>
        </div>
        <pre className="iwd-email">{debrief.thank_you_email}</pre>
      </section>}
    </div>}
    {!source.saved && <p className="iwd-muted iwd-small-text">This session wasn’t saved, so this debrief is gone once you leave this screen. Copy anything you want to keep.</p>}
    <div className="iwd-footer iwd-footer-row">
      {source.sessionId && source.saved && (confirmDelete
        ? <>
          <span className="iwd-muted iwd-small-text">Delete this session and its answers for good?</span>
          <button type="button" className="iwd-btn iwd-btn-ghost" onClick={() => setConfirmDelete(false)} disabled={deleting}>Keep</button>
          <button type="button" className="iwd-btn iwd-btn-danger" onClick={() => { void remove(); }} disabled={deleting}>{deleting && <Loader2 size={14} className="iwd-spin" aria-hidden="true" />}Delete</button>
        </>
        : <button type="button" className="iwd-btn iwd-btn-ghost" onClick={() => setConfirmDelete(true)}><Trash2 size={14} aria-hidden="true" /> Delete session</button>)}
    </div>
  </div>;
}
