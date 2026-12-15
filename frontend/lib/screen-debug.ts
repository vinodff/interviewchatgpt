/**
 * Debugging from screenshots, shared by the desktop page and the analyze route. The first look at a screen
 * decides whether it needs Think mode (a deeper second pass). For a bug, that pass can also read the code
 * of the repository opened in the desktop app: the page finds the files and lines the error names and
 * sends them along. Running notes on the project carry what was learned from one screenshot to the next.
 */

/** What kind of screen it was, decided by the model in its first look. */
export type ScreenKind = "debug" | "coding_problem" | "mcq" | "question" | "other";
export const SCREEN_KINDS: readonly ScreenKind[] = ["debug", "coding_problem", "mcq", "question", "other"];
/** What a Think pass is told the screen is: a bug, a hard coding problem, or another hard question. */
export type ThinkKind = Extract<ScreenKind, "debug" | "coding_problem" | "question">;

/** A piece of the user's repository, sent with a Think pass: real code, so a fix can name the exact line. */
export type RepoCodePiece = { path: string; start: number; end: number; text: string };

/** Running notes on the user's project (stack, folders and files seen, the bug so far). */
export const PROJECT_NOTES_LIMIT = 2000;
/** The opened repository's map: its overview and its files by folder. */
export const REPO_MAP_LIMIT = 10_000;
export const REPO_CODE_LIMITS = { pieces: 12, pathChars: 400, pieceChars: 4000, totalChars: 16_000 } as const;
/** Strings from the screen that locate the code: file paths with lines, function names, error names. */
export const SEARCH_TERM_LIMITS = { terms: 10, chars: 200 } as const;

const CONTROL = /[\u0000-\u0008\u000b-\u001f\u007f]/g;

/** Plain text, bounded, keeping line breaks and tabs. */
function block(value: unknown, limit: number): string {
  return typeof value === "string" ? value.replace(/\r\n?/g, "\n").replace(CONTROL, " ").trim().slice(0, limit) : "";
}

export function sanitizeProjectNotes(value: unknown): string {
  return block(value, PROJECT_NOTES_LIMIT);
}

export function sanitizeRepoMap(value: unknown): string {
  return block(value, REPO_MAP_LIMIT);
}

/** The search terms from a first look: short single-line strings, at most ten. */
export function sanitizeSearchTerms(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  const terms: string[] = [];
  for (const item of value) {
    if (terms.length >= SEARCH_TERM_LIMITS.terms) break;
    if (typeof item !== "string") continue;
    const term = item.replace(/[\u0000-\u001f\u007f]/g, " ").trim().slice(0, SEARCH_TERM_LIMITS.chars);
    if (term && !terms.includes(term)) terms.push(term);
  }
  return terms;
}

/**
 * Repository code from the desktop: at most twelve pieces and 16,000 characters together (longer pieces
 * are cut, and pieces past the total are left out). Null when the shape is wrong.
 */
export function sanitizeRepoCode(value: unknown): RepoCodePiece[] | null {
  if (!Array.isArray(value)) return null;
  const pieces: RepoCodePiece[] = [];
  let total = 0;
  for (const item of value.slice(0, REPO_CODE_LIMITS.pieces)) {
    if (!item || typeof item !== "object" || Array.isArray(item)) return null;
    const raw = item as Record<string, unknown>;
    if (typeof raw.path !== "string" || typeof raw.text !== "string" || !Number.isInteger(raw.start) || !Number.isInteger(raw.end)) return null;
    const start = raw.start as number; const end = raw.end as number;
    if (start < 1 || end < start) return null;
    const path = raw.path.replace(/[\u0000-\u001f\u007f]/g, "").trim().slice(0, REPO_CODE_LIMITS.pathChars);
    const room = REPO_CODE_LIMITS.totalChars - total;
    if (!path || room <= 0) continue;
    const text = block(raw.text, Math.min(REPO_CODE_LIMITS.pieceChars, room));
    if (!text) continue;
    total += text.length;
    pieces.push({ path, start, end, text });
  }
  return pieces;
}

/** The Think request the desktop sends after a first look asked for one. Null when the shape is wrong. */
export function sanitizeThink(value: unknown): { question: string; kind: ThinkKind } | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  const raw = value as Record<string, unknown>;
  if (raw.kind !== "debug" && raw.kind !== "coding_problem" && raw.kind !== "question") return null;
  const question = typeof raw.question === "string" ? raw.question.replace(/[\u0000-\u001f\u007f]/g, " ").trim().slice(0, 300) : "";
  return { question, kind: raw.kind };
}
