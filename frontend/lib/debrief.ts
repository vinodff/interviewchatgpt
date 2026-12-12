import type { Session, Turn } from "./types";
import type { AnswerEntry } from "./desktop-answers";
import type { Transcript } from "./protocol";

/**
 * The after-session debrief: the questions asked, what to prepare next, questions to practise, and a
 * thank-you note. The app only records what the user said when the speech was told apart from the
 * interviewer's, so delivery feedback is given only from those lines.
 */
export type DebriefItem = { question: string; answer: string };
export type DebriefRequest = { title: string; company: string; role: string; session_type: "interview" | "meeting" | "ai_round"; items: DebriefItem[]; candidate_lines: string[] };
export type Debrief = { summary: string; topics: string[]; went_well: string[]; to_fix: string[]; to_prepare: string[]; practice: string[]; thank_you_email: string };
/** What the debrief view needs: the request, plus the saved session it came from, if any. */
export type DebriefSource = { request: DebriefRequest; sessionId: string | null; saved: boolean };

export const DEBRIEF_LIMITS = { items: 30, question: 400, answer: 1200, lines: 40, line: 300, title: 160 } as const;

const clean = (value: unknown, limit: number) => typeof value === "string" ? value.replace(/[\u0000-\u0008\u000b-\u001f\u007f]/g, " ").replace(/[ \t]+/g, " ").trim().slice(0, limit) : "";
const list = (value: unknown, limit: number, count: number) => Array.isArray(value) ? value.map(item => clean(item, limit)).filter(Boolean).slice(0, count) : [];
/** One-tap follow-ups re-ask an earlier question; the debrief counts each question once. */
const isFollowUp = (question: string) => /^follow-up\b/i.test(question.trim());

function uniqueItems(items: Array<{ question?: string; answer?: string }>): DebriefItem[] {
  const seen = new Set<string>();
  const result: DebriefItem[] = [];
  for (const item of items) {
    const question = clean(item.question, DEBRIEF_LIMITS.question);
    const key = question.toLowerCase();
    if (!question || isFollowUp(question) || seen.has(key)) continue;
    seen.add(key);
    result.push({ question, answer: clean(item.answer, DEBRIEF_LIMITS.answer) });
  }
  return result.slice(-DEBRIEF_LIMITS.items);
}

/** The finished answers of a session that just ended. */
export function debriefItemsFromEntries(entries: readonly AnswerEntry[]): DebriefItem[] {
  return uniqueItems(entries.filter(entry => entry.done && entry.answer.trim()));
}

/** The answered turns of a saved session. */
export function debriefItemsFromTurns(turns: readonly Turn[] = []): DebriefItem[] {
  return uniqueItems(turns.filter(turn => turn.question && turn.answer));
}

/** What the user said, when the speech was recognized as theirs. */
export function candidateLines(transcripts: readonly Transcript[]): string[] {
  return transcripts.filter(line => line.role === "user" && line.final && line.text.trim()).map(line => clean(line.text, DEBRIEF_LIMITS.line)).slice(-DEBRIEF_LIMITS.lines);
}

/** A saved session as a debrief source. Only speech recognized as the user's counts as theirs. */
export function debriefFromSavedSession(session: Session): DebriefSource {
  const turns = session.turns ?? [];
  const type = /^Meeting\b/.test(session.title) ? "meeting" : /^AI-allowed round\b/.test(session.title) ? "ai_round" : "interview";
  return {
    request: {
      title: clean(session.title, DEBRIEF_LIMITS.title), company: "", role: "", session_type: type, items: debriefItemsFromTurns(turns),
      candidate_lines: turns.filter(turn => turn.role === "user" && turn.text.trim()).map(turn => clean(turn.text, DEBRIEF_LIMITS.line)).slice(-DEBRIEF_LIMITS.lines),
    },
    sessionId: session.id, saved: session.retention !== false,
  };
}

export function sanitizeDebriefRequest(body: Record<string, unknown>): DebriefRequest | null {
  const items = Array.isArray(body.items) ? uniqueItems(body.items.filter((item): item is Record<string, unknown> => !!item && typeof item === "object") as Array<{ question?: string; answer?: string }>) : [];
  if (!items.length) return null;
  const type = body.session_type === "meeting" || body.session_type === "ai_round" ? body.session_type : "interview";
  return {
    title: clean(body.title, DEBRIEF_LIMITS.title), company: clean(body.company, 80), role: clean(body.role, 120), session_type: type,
    items, candidate_lines: list(body.candidate_lines, DEBRIEF_LIMITS.line, DEBRIEF_LIMITS.lines),
  };
}

export function parseDebrief(value: unknown): Debrief | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  const record = value as Record<string, unknown>;
  const summary = clean(record.summary, 600);
  if (!summary) return null;
  const email = typeof record.thank_you_email === "string" ? record.thank_you_email.replace(/[\u0000-\u0008\u000b-\u001f\u007f]/g, " ").trim().slice(0, 2500) : "";
  return {
    summary, topics: list(record.topics, 120, 8), went_well: list(record.went_well, 300, 4), to_fix: list(record.to_fix, 300, 4),
    to_prepare: list(record.to_prepare, 300, 6), practice: list(record.practice, 300, 6), thank_you_email: email,
  };
}

export function debriefMarkdown(debrief: Debrief, title: string): string {
  const section = (heading: string, items: readonly string[]) => items.length ? `## ${heading}\n${items.map(item => `- ${item}`).join("\n")}` : "";
  return [
    `# Debrief: ${title}`, debrief.summary,
    debrief.topics.length ? `**Topics:** ${debrief.topics.join(", ")}` : "",
    section("What went well", debrief.went_well), section("What to fix", debrief.to_fix),
    section("Prepare next", debrief.to_prepare), section("Practise these", debrief.practice),
    debrief.thank_you_email ? `## Thank-you email\n${debrief.thank_you_email}` : "",
  ].filter(Boolean).join("\n\n") + "\n";
}
