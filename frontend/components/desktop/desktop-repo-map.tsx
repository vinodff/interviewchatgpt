"use client";
import { useEffect, useState } from "react";
import { ArrowLeft, Check, Copy } from "lucide-react";
import type { RepoIndex } from "@/lib/repo-index";

type Props = { repo: RepoIndex; onBack: () => void };

/** The opened repository's map: languages, folders, entry points, dependencies and key files. Built locally, no AI call. */
export function DesktopRepoMap({ repo, onBack }: Props) {
  const [copied, setCopied] = useState(false);
  useEffect(() => { if (!copied) return; const timer = setTimeout(() => setCopied(false), 1500); return () => clearTimeout(timer); }, [copied]);
  async function copy() {
    try { await navigator.clipboard.writeText(repo.overview); setCopied(true); } catch { setCopied(false); }
  }
  const routes = repo.symbols.filter(symbol => symbol.kind === "route").length;
  return <div className="iwd-body">
    <div className="iwd-label-row">
      <button type="button" className="iwd-btn iwd-btn-ghost iwd-small" onClick={onBack}><ArrowLeft size={14} aria-hidden="true" /> Back</button>
      <span className="iwd-spacer" />
      <button type="button" className="iwd-btn iwd-btn-ghost iwd-small" onClick={() => { void copy(); }}>{copied ? <Check size={13} aria-hidden="true" /> : <Copy size={13} aria-hidden="true" />}{copied ? "Copied" : "Copy map"}</button>
    </div>
    <h2 className="iwd-past-title">{repo.name}</h2>
    <p className="iwd-muted iwd-small-text">{repo.fileCount.toLocaleString("en-US")} files read · {repo.symbols.length.toLocaleString("en-US")} functions and types{routes ? ` · ${routes} routes` : ""}{repo.skipped ? ` · ${repo.skipped.toLocaleString("en-US")} skipped (binary, dependency, secret or very large files)` : ""}</p>
    {repo.truncated && <p className="iwd-hint">This is a large repository, so only part of it was read. Open a sub-folder for full coverage.</p>}
    <pre className="iwd-repo-map">{repo.overview}</pre>
    <p className="iwd-muted iwd-small-text">While you’re live, questions about this code get answers that cite its files and lines. The live menu has a Repo walkthrough you can practise with.</p>
  </div>;
}
