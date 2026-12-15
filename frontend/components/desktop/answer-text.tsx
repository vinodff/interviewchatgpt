"use client";
import { Fragment, useMemo, useState, type ReactNode } from "react";
import { Check, Copy } from "lucide-react";
import { formatAnswer } from "@/lib/answer-format";

/** **bold** and `code` only, rendered as React elements (never as HTML). */
function inline(text: string): ReactNode[] {
  return text.split(/(\*\*[^*\n]+\*\*|`[^`\n]+`)/g).filter(Boolean).map((part, index) => {
    if (part.startsWith("**") && part.endsWith("**") && part.length > 4) return <strong key={index}>{part.slice(2, -2)}</strong>;
    if (part.startsWith("`") && part.endsWith("`") && part.length > 2) return <code key={index}>{part.slice(1, -1)}</code>;
    return <Fragment key={index}>{part}</Fragment>;
  });
}

const BULLET = /^\s*(?:[-*•]|\d+[.)])\s+/;
const ORDERED = /^\s*(\d+)[.)]\s+/;

/**
 * Paragraphs, and lists inside them: a label line followed by "1. …" steps renders as the label and a
 * list. Numbered steps split by code blocks keep counting ("2." after the first block stays 2).
 */
function Prose({ text }: { text: string }) {
  const nodes: ReactNode[] = [];
  for (const block of text.split(/\n{2,}/).map(part => part.trim()).filter(Boolean)) {
    let run: string[] = [];
    let runKind: "p" | "ol" | "ul" = "p";
    const flush = () => {
      if (!run.length) return;
      const key = nodes.length;
      if (runKind === "p") nodes.push(<p key={key}>{run.map((line, item) => <Fragment key={item}>{item > 0 && <br />}{inline(line.replace(/^#{1,6}\s+/, ""))}</Fragment>)}</p>);
      else {
        const items = run.map((line, item) => <li key={item}>{inline(line.replace(BULLET, ""))}</li>);
        const start = runKind === "ol" ? Number(ORDERED.exec(run[0])?.[1]) : 1;
        nodes.push(runKind === "ol" ? <ol key={key} start={start > 1 ? start : undefined}>{items}</ol> : <ul key={key}>{items}</ul>);
      }
      run = [];
    };
    for (const line of block.split("\n").map(part => part.trim()).filter(Boolean)) {
      const kind = !BULLET.test(line) ? "p" : ORDERED.test(line) ? "ol" : "ul";
      if (kind !== runKind) { flush(); runKind = kind; }
      run.push(line);
    }
    flush();
  }
  return <>{nodes}</>;
}

export function CodeBlock({ code, language }: { code: string; language?: string }) {
  const [copied, setCopied] = useState(false);
  async function copy() {
    try { await navigator.clipboard.writeText(code); setCopied(true); setTimeout(() => setCopied(false), 1500); }
    catch { setCopied(false); }
  }
  return <figure className="iwd-code">
    <figcaption><span>{language || "code"}</span><button type="button" onClick={() => { void copy(); }} aria-label="Copy code">{copied ? <Check size={13} aria-hidden="true" /> : <Copy size={13} aria-hidden="true" />}{copied ? "Copied" : "Copy"}</button></figcaption>
    <pre><code>{code}</code></pre>
  </figure>;
}

export function AnswerText({ answer }: { answer: string }) {
  const segments = useMemo(() => formatAnswer(answer), [answer]);
  return <>{segments.map(segment => {
    const text = answer.slice(segment.start, segment.end);
    if (segment.kind === "fence") return null;
    if (segment.kind === "code") return <CodeBlock key={segment.start} code={text.replace(/\s+$/, "")} language={segment.language} />;
    return <Prose key={segment.start} text={text} />;
  })}</>;
}
