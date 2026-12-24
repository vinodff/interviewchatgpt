import { GuideLink } from "./guide-link";
import type { ReactNode } from "react";
import { ArrowRight, Lightbulb, MessageSquareQuote } from "lucide-react";

/** A tip or caution set apart from the running text. */
export function Callout({ title, children }: { title: string; children: ReactNode }) {
  return <aside className="blog-callout"><p className="blog-callout-title"><Lightbulb size={16} aria-hidden="true" />{title}</p><div>{children}</div></aside>;
}

/** A sample answer a reader can adapt, labelled with who it suits. */
export function SampleAnswer({ label, children }: { label: string; children: ReactNode }) {
  return <figure className="blog-sample"><figcaption><MessageSquareQuote size={15} aria-hidden="true" />{label}</figcaption><blockquote>{children}</blockquote></figure>;
}

/** The one product mention a post makes, placed where it is relevant. */
export function ProductNote({ children, href = "/interview?view=live", cta = "Try it with free minutes" }: { children: ReactNode; href?: string; cta?: string }) {
  return <aside className="blog-product"><div>{children}</div><GuideLink href={href} className="button button-primary">{cta} <ArrowRight size={16} aria-hidden="true" /></GuideLink></aside>;
}

/** A simple comparison table that scrolls sideways on a phone instead of squeezing. */
export function CompareTable({ caption, head, rows }: { caption: string; head: readonly string[]; rows: readonly (readonly ReactNode[])[] }) {
  return <div className="blog-table" role="region" aria-label={caption} tabIndex={0}>
    <table>
      <caption>{caption}</caption>
      <thead><tr>{head.map(cell => <th key={cell} scope="col">{cell}</th>)}</tr></thead>
      <tbody>{rows.map((row, index) => <tr key={index}>{row.map((cell, cellIndex) => cellIndex === 0 ? <th key={cellIndex} scope="row">{cell}</th> : <td key={cellIndex}>{cell}</td>)}</tr>)}</tbody>
    </table>
  </div>;
}
