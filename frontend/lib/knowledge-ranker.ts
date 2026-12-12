import { classifyQuestion } from "./question-kind";
import type { Evidence } from "./types";

/**
 * Picks the uploaded text (resume, notes, job description) that an answer should draw on.
 *
 * A session loads its selected sources once and ranks them here for every question, in the browser, with
 * no network wait. Personal questions ("tell me about yourself", "your projects", any behavioral question)
 * always get the resume itself, in reading order, because a resume rarely shares words with the question.
 * Other questions get the best keyword matches (BM25), with neighbouring pieces joined.
 */
export type KnowledgeChunk = { id: string; source_id: string; project_id?: string | null; source_name: string; text: string; locator?: string };
type PreparedChunk = KnowledgeChunk & { order: number; terms: Map<string, number>; length: number };
export type KnowledgeBase = { chunks: PreparedChunk[]; resumeSourceIds: Set<string>; df: Map<string, number>; averageLength: number };

export const RESUME_EVIDENCE_CHARS = 3500;
export const EVIDENCE_CHARS = 2400;
/** What one session loads: enough for a long resume, a job description and some notes. */
export const KNOWLEDGE_LIMITS = { chunksPerSource: 300, sources: 12, totalChars: 250_000 } as const;

const STOP = new Set(("a an and are as at be been but by can could did do does doing for from had has have how i if in into is it its " +
  "me my of on or our please so tell than that the their them then there these they this to was we were what when where which who why " +
  "will with would you your yours yourself about explain describe give some any also just like okay ok right well now very really one " +
  "more most other such only own same few each both all should shall may might must let us know think").split(" "));

/** Lower-cased words, lightly stemmed so "projects" matches "project" and "deployed" matches "deploy". */
export function knowledgeTerms(text: string): string[] {
  const words = text.toLowerCase().match(/[a-z0-9]+(?:\+\+|#)?|\.net\b/g) || [];
  return words.filter(word => word.length > 1 && !STOP.has(word)).map(stem);
}

function stem(word: string): string {
  if (/[0-9+#.]/.test(word) || word.length <= 4) return word;
  if (word.endsWith("ies") && word.length > 5) return `${word.slice(0, -3)}y`;
  if (word.endsWith("ing") && word.length > 6) return word.slice(0, -3);
  if (word.endsWith("ed") && word.length > 5) return word.slice(0, -2);
  if (word.endsWith("es") && /(?:ch|sh|x|ss)es$/.test(word)) return word.slice(0, -2);
  if (word.endsWith("s") && !word.endsWith("ss")) return word.slice(0, -1);
  return word;
}

/** Text a person wrote, not binary bytes read as text (a .docx or image uploaded as plain text). */
export function isReadableText(text: string): boolean {
  if (text.length < 12 || /�/.test(text)) return false;
  const visible = text.replace(/\s+/g, "");
  if (!visible.length) return false;
  const letters = (visible.match(/[A-Za-zÀ-ɏऀ-෿]/g) || []).length;
  return letters / visible.length >= 0.55;
}

const RESUME_NAME = /\b(?:resume|résumé|cv|curriculum|biodata|bio-data)\b|resume|_cv\b/i;
const RESUME_SECTIONS = /\b(?:education|experience|projects?|skills|certifications?|internships?|achievements|objective|summary|cgpa|gpa|b\.?\s?tech|linkedin|github)\b/gi;

/** A resume, by its file name or by the section headings near its start. */
export function looksLikeResume(name: string, firstText: string): boolean {
  if (RESUME_NAME.test(name)) return true;
  const sections = new Set((firstText.slice(0, 4000).match(RESUME_SECTIONS) || []).map(word => word.toLowerCase().replace(/\s/g, "")));
  return sections.size >= 3;
}

const sectionNumber = (chunk: KnowledgeChunk) => { const match = /(\d+)/.exec(chunk.locator || ""); return match ? Number(match[1]) : Number.MAX_SAFE_INTEGER; };
const normalized = (text: string) => text.replace(/\s+/g, " ").trim().toLowerCase();

/**
 * Readable pieces only, each once, in reading order per source. Pieces wholly contained in a longer piece
 * of the same source are dropped: older uploads stored ~100 overlapping scraps of each document's last lines.
 */
export function cleanKnowledgeChunks<T extends KnowledgeChunk>(chunks: readonly T[], limits: { totalChars?: number } = {}): T[] {
  const bySource = new Map<string, T[]>();
  for (const chunk of chunks) {
    if (typeof chunk.text !== "string" || !isReadableText(chunk.text)) continue;
    const list = bySource.get(chunk.source_id) ?? [];
    list.push(chunk); bySource.set(chunk.source_id, list);
  }
  const kept: T[] = [];
  let total = 0;
  const budget = limits.totalChars ?? KNOWLEDGE_LIMITS.totalChars;
  for (const list of bySource.values()) {
    const ordered = [...list].sort((a, b) => sectionNumber(a) - sectionNumber(b));
    const texts = ordered.map(chunk => normalized(chunk.text));
    ordered.forEach((chunk, index) => {
      const text = texts[index];
      const covered = texts.some((other, at) => at !== index && other.length >= text.length && other.includes(text) && (other.length > text.length || at < index));
      if (covered || total + chunk.text.length > budget) return;
      total += chunk.text.length;
      kept.push(chunk);
    });
  }
  return kept;
}

export function prepareKnowledge(chunks: readonly KnowledgeChunk[], resumeSourceIds: Iterable<string> = []): KnowledgeBase {
  const cleaned = cleanKnowledgeChunks(chunks);
  const resumes = new Set(resumeSourceIds);
  const firstTextBySource = new Map<string, string>();
  for (const chunk of cleaned) firstTextBySource.set(chunk.source_id, (firstTextBySource.get(chunk.source_id) ?? "") + " " + chunk.text);
  for (const chunk of cleaned) if (!resumes.has(chunk.source_id) && looksLikeResume(chunk.source_name, firstTextBySource.get(chunk.source_id) ?? "")) resumes.add(chunk.source_id);
  const df = new Map<string, number>();
  const prepared = cleaned.map((chunk, order) => {
    const terms = new Map<string, number>();
    for (const term of knowledgeTerms(`${chunk.text} ${chunk.source_name.replace(/\.[a-z0-9]+$/i, "")}`)) terms.set(term, (terms.get(term) ?? 0) + 1);
    for (const term of terms.keys()) df.set(term, (df.get(term) ?? 0) + 1);
    return { ...chunk, order, terms, length: [...terms.values()].reduce((sum, count) => sum + count, 0) };
  });
  const averageLength = prepared.length ? prepared.reduce((sum, chunk) => sum + chunk.length, 0) / prepared.length : 1;
  return { chunks: prepared, resumeSourceIds: resumes, df, averageLength };
}

const PERSONAL = new RegExp([
  String.raw`\b(?:tell|talk)\s+(?:me|us)\s+(?:a\s+(?:bit|little)\s+)?about\s+(?:yourself|you)\b`,
  String.raw`\bintroduce\s+yourself\b`, String.raw`\babout\s+yourself\b`,
  String.raw`\b(?:tell|talk)\s+(?:me|us)\b[^?.!]{0,40}\byour\b`, String.raw`\b(?:describe|explain|share|elaborate\s+on|walk\s+(?:me|us)\s+through)\s+(?:about\s+|on\s+)?(?:one\s+of\s+)?your\b`,
  String.raw`\bwalk\s+(?:me|us)\s+through\s+(?:your|the)\s+(?:resume|cv|background|profile|experience|career|projects?)\b`,
  String.raw`\byour\s+(?:resume|cv|background|experience|projects?|skills?|education|degree|college|university|internships?|roles?|work|job|career|strengths?|weakness(?:es)?|achievements?|accomplishments?|certifications?|hobbies|interests|goals|profile|journey|tech\s+stack|stack|responsibilit(?:y|ies)|team|company|current|previous|last|final[-\s]year|major|cgpa|gpa|contributions?|tools)\b`,
  String.raw`\b(?:have|had)\s+you\s+(?:ever\s+)?(?:worked|used|built|done|led|handled|implemented|deployed|written|created|designed|faced|learned|managed)\b`,
  String.raw`\bdid\s+you\s+(?:work|use|build|do|implement|learn|deploy|design|create|lead|study)\b`,
  String.raw`\bwhat\s+(?:did|do|have)\s+you\s+(?:do|done|work|worked|build|built|learn|learned|use|used)\b`,
  String.raw`\b(?:are|were)\s+you\s+(?:familiar|experienced|comfortable|good|working|involved)\b`,
  String.raw`\bwhy\s+should\s+(?:we|i)\s+hire\s+you\b`, String.raw`\bwhere\s+do\s+you\s+see\s+yourself\b`,
  String.raw`\bwhy\s+(?:are\s+you|do\s+you\s+want|did\s+you\s+(?:leave|choose|apply))\b`,
  String.raw`\bmy\s+(?:resume|cv|projects?|experience|skills?|background|profile)\b`,
  String.raw`\b(?:resume|cv)\b`,
].join("|"), "i");

/** A question about the candidate's own life and work, which only their resume can answer. */
export function isPersonalQuestion(question: string): boolean {
  return PERSONAL.test(question) || classifyQuestion(question) === "behavioral";
}

function bm25(base: KnowledgeBase, chunk: PreparedChunk, query: readonly string[]): number {
  const total = base.chunks.length;
  let score = 0;
  for (const term of query) {
    const frequency = chunk.terms.get(term);
    if (!frequency) continue;
    const documents = base.df.get(term) ?? 0;
    const idf = Math.log(1 + (total - documents + 0.5) / (documents + 0.5));
    score += idf * (frequency * 2.2) / (frequency + 1.2 * (0.25 + 0.75 * chunk.length / base.averageLength));
  }
  return score;
}

/** Join pieces of one source in reading order, dropping the overlap the splitter repeats at each boundary. */
export function joinChunks(chunks: readonly KnowledgeChunk[], limit: number): string {
  let text = "";
  let previous = -2;
  for (const chunk of [...chunks].sort((a, b) => sectionNumber(a) - sectionNumber(b))) {
    const piece = chunk.text.trim();
    const section = sectionNumber(chunk);
    if (!text) text = piece;
    else if (section === previous + 1) text += piece.slice(overlapLength(text, piece));
    else text += `\n…\n${piece}`;
    previous = section;
    if (text.length >= limit) break;
  }
  return text.length > limit ? `${text.slice(0, limit).replace(/\s+\S*$/, "")} …` : text;
}

function overlapLength(left: string, right: string): number {
  const max = Math.min(160, left.length, right.length);
  for (let size = max; size >= 12; size--) if (left.endsWith(right.slice(0, size))) return size;
  return 0;
}

const toEvidence = (source: KnowledgeChunk, id: string, text: string, locator: string, score: number): Evidence => ({
  id, source_id: source.source_id, project_id: source.project_id ?? null, source_name: source.source_name, text, locator, score: Math.max(0.01, Math.min(0.99, score)), verified_contribution: false,
});

/**
 * The evidence for one question: the resume first for personal questions, then the strongest matching
 * passages from any selected source (resume included for specific questions), at most `limit` items.
 */
export function selectEvidence(base: KnowledgeBase | null, question: string, limit = 3): Evidence[] {
  if (!base || !base.chunks.length || limit <= 0) return [];
  const query = [...new Set(knowledgeTerms(question))];
  const scored = base.chunks.map(chunk => ({ chunk, score: query.length ? bm25(base, chunk, query) : 0 })).sort((a, b) => b.score - a.score || a.chunk.order - b.chunk.order);
  const best = scored[0]?.score ?? 0;
  const evidence: Evidence[] = [];
  const usedSources = new Set<string>();

  if (isPersonalQuestion(question) && base.resumeSourceIds.size) {
    // The resume with the strongest match, or the first one when nothing matches.
    const resumeScores = new Map<string, number>();
    for (const { chunk, score } of scored) if (base.resumeSourceIds.has(chunk.source_id)) resumeScores.set(chunk.source_id, (resumeScores.get(chunk.source_id) ?? 0) + score);
    const resumeId = [...resumeScores.entries()].sort((a, b) => b[1] - a[1])[0]?.[0];
    const pieces = base.chunks.filter(chunk => chunk.source_id === resumeId);
    if (pieces.length) {
      const whole = pieces.reduce((sum, chunk) => sum + chunk.text.length, 0) <= RESUME_EVIDENCE_CHARS * 1.1;
      // A long resume keeps its opening (name, summary, skills) and the parts that match the question.
      const chosen = whole ? pieces : [pieces[0], ...scored.filter(item => item.chunk.source_id === resumeId && item.chunk !== pieces[0] && item.score > 0).map(item => item.chunk), ...pieces.slice(1)]
        .filter((chunk, index, all) => all.indexOf(chunk) === index)
        .reduce<{ list: KnowledgeChunk[]; size: number }>((acc, chunk) => acc.size + chunk.text.length > RESUME_EVIDENCE_CHARS ? acc : { list: [...acc.list, chunk], size: acc.size + chunk.text.length }, { list: [], size: 0 }).list;
      evidence.push(toEvidence(pieces[0], `resume:${resumeId}`, joinChunks(chosen, RESUME_EVIDENCE_CHARS), whole ? "Whole resume" : "Resume excerpts", 0.95));
      usedSources.add(resumeId!);
    }
  }

  // Keyword matches: a passage needs a real share of the best match, so one shared common word is not enough.
  const threshold = Math.max(0.5, best * 0.35);
  for (const { chunk, score } of scored) {
    if (evidence.length >= limit || score < threshold) break;
    if (usedSources.has(chunk.source_id) && base.resumeSourceIds.has(chunk.source_id)) continue;
    if (evidence.some(item => item.id === chunk.id || item.id.split("+").includes(chunk.id))) continue;
    // Join the neighbouring piece when the passage continues into it.
    const next = base.chunks.find(other => other.source_id === chunk.source_id && sectionNumber(other) === sectionNumber(chunk) + 1);
    const nextScore = next ? bm25(base, next, query) : 0;
    const pieces = next && nextScore >= threshold * 0.6 ? [chunk, next] : [chunk];
    evidence.push(toEvidence(chunk, pieces.map(piece => piece.id).join("+"), joinChunks(pieces, EVIDENCE_CHARS), chunk.locator || "Excerpt", best ? score / best : 0.5));
  }
  return evidence;
}
