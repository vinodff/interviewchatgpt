import { classifyQuestion } from "./question-kind";
import { REPO_CODE_LIMITS, REPO_MAP_LIMIT, type RepoCodePiece } from "./screen-debug";
import type { Evidence } from "./types";

/**
 * A code repository opened in the desktop app (a take-home, the project you'll walk through, or the
 * codebase a company handed over). The app reads the folder; this indexes it in memory so answers can
 * cite real files and lines, and builds a plain map of the project without any AI call.
 */
export type RepoFile = { path: string; size: number; text: string };
export type RepoSnapshot = { name: string; files: RepoFile[]; skipped: number; truncated: boolean };
export type RepoSymbol = { path: string; line: number; name: string; kind: "function" | "class" | "type" | "route" };
export type RepoChunk = { path: string; start: number; end: number; text: string; terms: Map<string, number>; length: number };
export type RepoIndex = {
  name: string;
  fileCount: number;
  lineCount: number;
  skipped: number;
  truncated: boolean;
  languages: Array<{ language: string; files: number; lines: number }>;
  folders: Array<{ path: string; files: number }>;
  entryPoints: string[];
  dependencies: string[];
  symbols: RepoSymbol[];
  chunks: RepoChunk[];
  /** How many chunks contain each term, for ranking. */
  documentFrequency: Map<string, number>;
  averageChunkLength: number;
  /** The map as text: shown in the app, and sent as evidence for questions about the whole project. */
  overview: string;
};

const MAX_FILES = 2000;
const MAX_FILE_CHARS = 200_000;
const MAX_TOTAL_CHARS = 8_000_000;
const CHUNK_LINES = 40;
const MAX_CHUNKS = 6000;
const MAX_SYMBOLS = 4000;
const EVIDENCE_CHARS = 1500;
const OVERVIEW_CHARS = 3800;

const LANGUAGES: Record<string, string> = {
  ts: "TypeScript", tsx: "TypeScript", js: "JavaScript", jsx: "JavaScript", mjs: "JavaScript", cjs: "JavaScript",
  py: "Python", java: "Java", kt: "Kotlin", kts: "Kotlin", go: "Go", rs: "Rust", rb: "Ruby", php: "PHP",
  cs: "C#", cpp: "C++", cc: "C++", cxx: "C++", hpp: "C++", h: "C/C++ header", c: "C", swift: "Swift", scala: "Scala",
  dart: "Dart", vue: "Vue", svelte: "Svelte", sql: "SQL", sh: "Shell", ps1: "PowerShell", html: "HTML", css: "CSS",
  scss: "SCSS", md: "Markdown", json: "JSON", yml: "YAML", yaml: "YAML", toml: "TOML", xml: "XML", gradle: "Gradle", tf: "Terraform",
};
const CODE_LANGUAGES = new Set(["TypeScript", "JavaScript", "Python", "Java", "Kotlin", "Go", "Rust", "Ruby", "PHP", "C#", "C++", "C", "Swift", "Scala", "Dart", "Vue", "Svelte"]);
const ENTRY_NAMES = /(?:^|\/)(?:main|index|app|server|manage|wsgi|asgi|program|application|cli)\.(?:[jt]sx?|mjs|py|go|rs|java|kt|cs|rb|php)$|(?:^|\/)(?:Dockerfile|docker-compose\.ya?ml|Procfile|Makefile)$|(?:^|\/)cmd\/[^/]+\/main\.go$/i;
const STOP = new Set(("the and for you are with this that from have what how does why when where which would could should into about there their then than them they your our was were has had not but all any can use used using get set new let var const function return import export default class public private protected static void int string bool true false null none self this async await def elif else try catch finally except raise throw "
  + "repo repository code codebase project file files line lines tell explain walk through show give write").split(" "));

const extensionOf = (path: string) => /\.([a-z0-9]+)$/i.exec(path)?.[1].toLowerCase() || "";
const languageOf = (path: string) => /(?:^|\/)Dockerfile$/i.test(path) ? "Dockerfile" : LANGUAGES[extensionOf(path)] || "Other";

/** Validate what the desktop app returned: relative paths, bounded sizes, strings only. */
export function parseRepoSnapshot(value: unknown): RepoSnapshot | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  const raw = value as Record<string, unknown>;
  if (!Array.isArray(raw.files)) return null;
  const name = typeof raw.name === "string" ? raw.name.replace(/[\u0000-\u001f\u007f]/g, "").trim().slice(0, 120) : "";
  const files: RepoFile[] = [];
  let total = 0;
  for (const item of raw.files) {
    if (files.length >= MAX_FILES || total >= MAX_TOTAL_CHARS) break;
    if (!item || typeof item !== "object") continue;
    const file = item as Record<string, unknown>;
    const path = typeof file.path === "string" ? file.path.replace(/\\/g, "/") : "";
    if (!path || path.length > 400 || path.startsWith("/") || /(?:^|\/)\.\.(?:\/|$)/.test(path) || /^[a-z]:/i.test(path)) continue;
    if (typeof file.text !== "string") continue;
    const text = file.text.slice(0, MAX_FILE_CHARS);
    total += text.length;
    files.push({ path, size: typeof file.size === "number" && Number.isFinite(file.size) ? file.size : text.length, text });
  }
  if (!name && !files.length) return null;
  return {
    name: name || "repository",
    files,
    skipped: typeof raw.skipped === "number" && Number.isFinite(raw.skipped) ? Math.max(0, Math.floor(raw.skipped)) : 0,
    truncated: raw.truncated === true || files.length < raw.files.length,
  };
}

/** Split identifiers too: getUserById → get, user, by, id; snake_case → snake, case. */
export function repoTerms(text: string): string[] {
  const terms: string[] = [];
  for (const word of text.replace(/([a-z0-9])([A-Z])/g, "$1 $2").replace(/([A-Z]+)([A-Z][a-z])/g, "$1 $2").toLowerCase().split(/[^a-z0-9]+/)) {
    if (word.length < 3 || word.length > 40 || STOP.has(word) || /^\d+$/.test(word)) continue;
    terms.push(word.length > 4 ? word.replace(/(?:ies)$/, "y").replace(/(?:es|s)$/, "") : word);
  }
  return terms;
}

const SYMBOL_PATTERNS: Array<{ test: RegExp; languages: string[]; kind: RepoSymbol["kind"]; route?: boolean }> = [
  { test: /^\s*(?:export\s+)?(?:default\s+)?(?:async\s+)?function\s*\*?\s*([A-Za-z_$][\w$]*)/, languages: ["TypeScript", "JavaScript", "Vue", "Svelte"], kind: "function" },
  { test: /^\s*(?:export\s+)?(?:const|let)\s+([A-Za-z_$][\w$]*)\s*(?::[^=]+)?=\s*(?:async\s*)?(?:\([^)]*\)|[A-Za-z_$][\w$]*)\s*(?::[^=]+)?=>/, languages: ["TypeScript", "JavaScript", "Vue", "Svelte"], kind: "function" },
  { test: /^\s*(?:export\s+)?(?:default\s+)?(?:abstract\s+)?class\s+([A-Za-z_$][\w$]*)/, languages: ["TypeScript", "JavaScript", "Vue", "Svelte"], kind: "class" },
  { test: /^\s*(?:export\s+)?(?:interface|type|enum)\s+([A-Za-z_$][\w$]*)/, languages: ["TypeScript"], kind: "type" },
  { test: /\b(?:app|router|server|api)\.(get|post|put|patch|delete)\(\s*["'`]([^"'`]+)/i, languages: ["TypeScript", "JavaScript", "Python"], kind: "route", route: true },
  { test: /^\s*@(?:app|router|api|bp|blueprint)\.(get|post|put|patch|delete|route)\(\s*["']([^"']+)/i, languages: ["Python"], kind: "route", route: true },
  { test: /^\s*(?:async\s+)?def\s+([A-Za-z_]\w*)/, languages: ["Python"], kind: "function" },
  { test: /^\s*class\s+([A-Za-z_]\w*)/, languages: ["Python", "Ruby"], kind: "class" },
  { test: /^\s*def\s+(?:self\.)?([A-Za-z_]\w*[?!]?)/, languages: ["Ruby"], kind: "function" },
  { test: /^\s*@(Get|Post|Put|Patch|Delete|Request)Mapping\(\s*(?:value\s*=\s*)?"([^"]+)/, languages: ["Java", "Kotlin"], kind: "route", route: true },
  { test: /\b(?:class|interface|enum|record|struct|trait|object)\s+([A-Z]\w*)/, languages: ["Java", "Kotlin", "C#", "C++", "Swift", "Scala", "Dart", "PHP", "Rust"], kind: "class" },
  { test: /^\s*(?:pub(?:\([^)]*\))?\s+)?(?:async\s+)?fn\s+([A-Za-z_]\w*)/, languages: ["Rust"], kind: "function" },
  { test: /^func\s+(?:\([^)]*\)\s*)?([A-Za-z_]\w*)/, languages: ["Go"], kind: "function" },
  { test: /^type\s+([A-Za-z_]\w*)\s+(?:struct|interface)/, languages: ["Go"], kind: "type" },
  { test: /^\s*(?:public|private|protected|internal)?\s*(?:static\s+)?(?:suspend\s+)?fun\s+([A-Za-z_]\w*)/, languages: ["Kotlin"], kind: "function" },
  { test: /^\s*(?:public|private|protected|internal)\s+(?:static\s+|async\s+|virtual\s+|override\s+|final\s+|synchronized\s+)*[\w<>[\],.? ]+\s+([A-Za-z_]\w*)\s*\([^;]*$/, languages: ["Java", "C#"], kind: "function" },
  { test: /^\s*(?:public\s+|private\s+|protected\s+)?(?:static\s+)?function\s+([A-Za-z_]\w*)/, languages: ["PHP"], kind: "function" },
];

function symbolsOf(file: RepoFile, language: string): RepoSymbol[] {
  if (!CODE_LANGUAGES.has(language)) return [];
  const patterns = SYMBOL_PATTERNS.filter(pattern => pattern.languages.includes(language));
  const found: RepoSymbol[] = [];
  file.text.split("\n").forEach((line, index) => {
    if (line.length > 400) return;
    for (const pattern of patterns) {
      const match = pattern.test.exec(line);
      if (!match) continue;
      const name = pattern.route ? `${match[1].toUpperCase()} ${match[2]}` : match[1];
      if (!pattern.route && ["if", "for", "while", "switch", "catch", "return", "new"].includes(name)) continue;
      found.push({ path: file.path, line: index + 1, name: name.slice(0, 120), kind: pattern.kind });
      break;
    }
  });
  return found;
}

function dependenciesOf(files: RepoFile[]): string[] {
  const names = new Set<string>();
  const add = (name: string) => { const clean = name.trim(); if (clean && clean.length <= 60 && names.size < 60) names.add(clean); };
  for (const file of files) {
    const base = file.path.split("/").pop() || "";
    if (base === "package.json" && !file.path.includes("node_modules")) {
      try {
        const json = JSON.parse(file.text) as Record<string, unknown>;
        for (const key of ["dependencies", "devDependencies"]) {
          const deps = json[key];
          if (deps && typeof deps === "object") Object.keys(deps as Record<string, unknown>).slice(0, 40).forEach(add);
        }
      } catch { /* A broken manifest lists nothing. */ }
    } else if (/^requirements.*\.txt$/i.test(base)) {
      for (const line of file.text.split("\n")) { const match = /^\s*([A-Za-z0-9_.-]+)/.exec(line); if (match && !line.trim().startsWith("#")) add(match[1]); }
    } else if (base === "go.mod") {
      for (const match of file.text.matchAll(/^\s*(?:require\s+)?([a-z0-9.-]+\.[a-z]+\/[^\s]+)\s+v/gm)) add(match[1]);
    } else if (base === "Cargo.toml") {
      const section = /\[dependencies\]([\s\S]*?)(?:\n\[|$)/.exec(file.text)?.[1] || "";
      for (const match of section.matchAll(/^\s*([A-Za-z0-9_-]+)\s*=/gm)) add(match[1]);
    } else if (base === "pom.xml") {
      for (const match of file.text.matchAll(/<artifactId>([^<]+)<\/artifactId>/g)) add(match[1]);
    } else if (/^build\.gradle(?:\.kts)?$/.test(base)) {
      for (const match of file.text.matchAll(/(?:implementation|api|compile)\s*\(?\s*["']([^"':]+:[^"':]+)/g)) add(match[1]);
    } else if (base === "pyproject.toml") {
      const block = /dependencies\s*=\s*\[([\s\S]*?)\]/.exec(file.text)?.[1] || "";
      for (const match of block.matchAll(/["']([A-Za-z0-9_.-]+)/g)) add(match[1]);
    }
  }
  return [...names];
}

const formatNumber = (value: number) => value.toLocaleString("en-US");

function overviewOf(index: Omit<RepoIndex, "overview">): string {
  const lines = [
    `Repository: ${index.name} — ${formatNumber(index.fileCount)} files, ${formatNumber(index.lineCount)} lines${index.truncated ? " (large repository: only part of it was read)" : ""}.`,
    index.languages.length ? `Languages: ${index.languages.slice(0, 6).map(item => `${item.language} (${item.files} files)`).join(", ")}.` : "",
    index.folders.length ? `Main folders: ${index.folders.slice(0, 8).map(item => `${item.path}/ (${item.files})`).join(", ")}.` : "",
    index.entryPoints.length ? `Entry points and build files: ${index.entryPoints.slice(0, 8).join(", ")}.` : "",
    index.dependencies.length ? `Dependencies: ${index.dependencies.slice(0, 24).join(", ")}.` : "",
  ].filter(Boolean);
  const routes = index.symbols.filter(symbol => symbol.kind === "route").slice(0, 12);
  if (routes.length) lines.push(`Routes: ${routes.map(route => `${route.name} (${route.path}:${route.line})`).join("; ")}.`);
  const byFile = new Map<string, string[]>();
  for (const symbol of index.symbols) {
    if (symbol.kind === "route") continue;
    const list = byFile.get(symbol.path) || [];
    if (list.length < 6) list.push(symbol.name);
    byFile.set(symbol.path, list);
  }
  const keyFiles = [...byFile.entries()].sort((a, b) => b[1].length - a[1].length || a[0].localeCompare(b[0])).slice(0, 14);
  if (keyFiles.length) lines.push("Key files and what they define:", ...keyFiles.map(([path, names]) => `- ${path}: ${names.join(", ")}`));
  let text = lines.join("\n");
  if (text.length > OVERVIEW_CHARS) text = `${text.slice(0, OVERVIEW_CHARS - 1)}…`;
  return text;
}

export function buildRepoIndex(snapshot: RepoSnapshot): RepoIndex {
  const languages = new Map<string, { files: number; lines: number }>();
  const folders = new Map<string, number>();
  const symbols: RepoSymbol[] = [];
  const chunks: RepoChunk[] = [];
  const documentFrequency = new Map<string, number>();
  let lineCount = 0;
  for (const file of snapshot.files) {
    const language = languageOf(file.path);
    const lines = file.text.split("\n");
    lineCount += lines.length;
    const stat = languages.get(language) || { files: 0, lines: 0 };
    languages.set(language, { files: stat.files + 1, lines: stat.lines + lines.length });
    const top = file.path.includes("/") ? file.path.split("/")[0] : "";
    if (top) folders.set(top, (folders.get(top) || 0) + 1);
    if (symbols.length < MAX_SYMBOLS) symbols.push(...symbolsOf(file, language).slice(0, MAX_SYMBOLS - symbols.length));
    if (language === "JSON" && file.size > 50_000) continue; // lock files and data dumps are not worth searching
    for (let start = 0; start < lines.length && chunks.length < MAX_CHUNKS; start += CHUNK_LINES) {
      const text = lines.slice(start, start + CHUNK_LINES).join("\n");
      if (!text.trim()) continue;
      const terms = new Map<string, number>();
      for (const term of [...repoTerms(file.path), ...repoTerms(text)]) terms.set(term, (terms.get(term) || 0) + 1);
      for (const term of terms.keys()) documentFrequency.set(term, (documentFrequency.get(term) || 0) + 1);
      chunks.push({ path: file.path, start: start + 1, end: Math.min(lines.length, start + CHUNK_LINES), text, terms, length: [...terms.values()].reduce((sum, count) => sum + count, 0) });
    }
  }
  const entryPoints = snapshot.files.map(file => file.path).filter(path => ENTRY_NAMES.test(path) || /(?:^|\/)package\.json$/.test(path) && !path.includes("/node_modules/"))
    .sort((a, b) => a.split("/").length - b.split("/").length || a.localeCompare(b)).slice(0, 12);
  const base: Omit<RepoIndex, "overview"> = {
    name: snapshot.name,
    fileCount: snapshot.files.length,
    lineCount,
    skipped: snapshot.skipped,
    truncated: snapshot.truncated,
    languages: [...languages.entries()].map(([language, stat]) => ({ language, ...stat })).filter(item => item.language !== "Other").sort((a, b) => b.lines - a.lines),
    folders: [...folders.entries()].map(([path, files]) => ({ path, files })).sort((a, b) => b.files - a.files),
    entryPoints,
    dependencies: dependenciesOf(snapshot.files),
    symbols,
    chunks,
    documentFrequency,
    averageChunkLength: chunks.length ? chunks.reduce((sum, chunk) => sum + chunk.length, 0) / chunks.length : 1,
  };
  return { ...base, overview: overviewOf(base) };
}

const PROJECT_QUESTION = /\b(?:architecture|codebase|code base|repo(?:sitory)?|tech stack|folder structure|project structure|code structure|modules|dependencies|libraries (?:you|it) use|entry points?|design decisions|walk ?through (?:of )?(?:the|this|your) (?:code|repo|project|codebase|app)|walk me through (?:the|this|your) (?:code|repo|project|codebase|app)|how (?:does|is) (?:the|this|your) (?:app|application|service|system|project|code) (?:work|built|structured|organi[sz]ed))\b/i;

/** BM25 over the chunks, plus a boost when the question names a symbol or file. */
function rankChunks(index: RepoIndex, question: string): Array<{ chunk: RepoChunk; score: number; matched: number }> {
  const asked = [...new Set(repoTerms(question))];
  if (!asked.length) return [];
  const named = new Set(index.symbols.filter(symbol => symbol.kind !== "route" && symbol.name.length > 3 && new RegExp(`\\b${symbol.name.replace(/[$]/g, "\\$")}\\b`, "i").test(question)).map(symbol => `${symbol.path}:${symbol.line}`));
  const namedFiles = new Set(index.chunks.map(chunk => chunk.path).filter(path => { const base = path.split("/").pop() || ""; return base.length > 3 && question.toLowerCase().includes(base.toLowerCase()); }));
  const total = index.chunks.length;
  const k1 = 1.2, b = 0.75;
  return index.chunks.map(chunk => {
    let score = 0; let matched = 0;
    for (const term of asked) {
      const frequency = chunk.terms.get(term);
      if (!frequency) continue;
      matched += 1;
      const df = index.documentFrequency.get(term) || 1;
      const idf = Math.log(1 + (total - df + 0.5) / (df + 0.5));
      score += idf * (frequency * (k1 + 1)) / (frequency + k1 * (1 - b + b * chunk.length / index.averageChunkLength));
    }
    for (const key of named) { const [path, line] = key.split(/:(?=\d+$)/); if (path === chunk.path && Number(line) >= chunk.start && Number(line) <= chunk.end) score += 6; }
    if (namedFiles.has(chunk.path)) score += 3;
    return { chunk, score, matched };
  }).filter(item => item.score > 0).sort((a, b) => b.score - a.score);
}

/**
 * Evidence from the opened repository for this question: the project map for questions about the whole
 * project, then the best-matching code. Unrelated questions ("tell me about yourself") get nothing.
 */
export function repoEvidence(index: RepoIndex | null, question: string, limit = 2): Evidence[] {
  if (!index || !question.trim()) return [];
  // Opening a repo shows access, not authorship: behavioral answers stay with the resume and the user's own stories.
  if (classifyQuestion(question) === "behavioral") return [];
  const evidence: Evidence[] = [];
  const aboutProject = PROJECT_QUESTION.test(question) ||
    (/\b(?:project|app|application)\b/i.test(question) && question.toLowerCase().includes(index.name.toLowerCase()));
  if (aboutProject) evidence.push({ id: `repo_overview_${index.name}`, source_id: "repo:overview", project_id: null, source_name: `Repo map: ${index.name}`, text: index.overview, score: 1, locator: "project map", verified_contribution: false });
  const ranked = rankChunks(index, question);
  const best = ranked[0];
  // A single common word is noise; ask for two matched terms, or a strong single match on a named symbol or file.
  const strong = ranked.filter(item => item.matched >= 2 || item.score >= (best?.score ?? 0) * 0.8 && item.score >= 6);
  const seen = new Set<string>();
  for (const { chunk } of strong) {
    if (evidence.length >= limit + (aboutProject ? 1 : 0)) break;
    const key = `${chunk.path}:${chunk.start}`;
    if (seen.has(key)) continue;
    seen.add(key);
    const header = `// ${chunk.path} lines ${chunk.start}-${chunk.end}\n`;
    evidence.push({ id: `repo_${key}`, source_id: `repo:${chunk.path}`, project_id: null, source_name: `Repo: ${chunk.path}`, text: header + chunk.text.slice(0, EVIDENCE_CHARS - header.length), score: 0.9, locator: `${chunk.path}:${chunk.start}-${chunk.end}`, verified_contribution: false });
  }
  return evidence;
}

/** The request behind the live "Repo walkthrough" button. */
export function walkthroughPrompt(index: RepoIndex): string {
  return `Give me a five-minute walkthrough of the ${index.name} repository by following one real user action. Start with what the project does. Name only files, functions and dependencies supported by the repository. Explain the architecture, one design decision and known limitations. Separate observation from inference and never assume I wrote it. Use less time if evidence is limited. Finish with three likely reviewer questions separate from the spoken walkthrough.`;
}

export function repoSummaryLine(index: RepoIndex): string {
  const language = index.languages[0]?.language;
  return `${index.name} · ${formatNumber(index.fileCount)} files${language ? ` · mostly ${language}` : ""}`;
}

// ---- Debugging from screenshots --------------------------------------------------------------------------

/** Every file the index read (those with text), by path. */
function pathsOf(index: RepoIndex): string[] {
  return [...new Set(index.chunks.map(chunk => chunk.path))].sort((a, b) => a.localeCompare(b));
}

/**
 * The files by folder, one short line per folder ("src/lib/ api.ts, db.ts"), within limit characters.
 * Big folders list their first files and a count; when that is still too long, folders show counts only,
 * and past that the folders with the most files are kept.
 */
export function repoTree(index: RepoIndex, limit = 6000): string {
  const folders = new Map<string, string[]>();
  for (const path of pathsOf(index)) {
    const at = path.lastIndexOf("/");
    const folder = at < 0 ? "" : path.slice(0, at);
    const names = folders.get(folder) || [];
    names.push(at < 0 ? path : path.slice(at + 1));
    folders.set(folder, names);
  }
  const entries = [...folders.entries()];
  const line = (folder: string, names: string[], cap: number) => {
    const label = folder ? `${folder}/` : "./";
    if (names.length <= cap) return `${label} ${names.join(", ")}`;
    return cap === 0 ? `${label} (${names.length} files)` : `${label} ${names.slice(0, cap).join(", ")} +${names.length - cap} more`;
  };
  for (const cap of [40, 12, 4, 0]) {
    const text = entries.map(([folder, names]) => line(folder, names, cap)).join("\n");
    if (text.length <= limit) return text;
  }
  const kept = new Set<string>(); let used = 0;
  for (const [folder, names] of [...entries].sort((a, b) => b[1].length - a[1].length)) {
    const size = line(folder, names, 0).length + 1;
    if (used + size > limit - 40) break;
    kept.add(folder); used += size;
  }
  const lines = entries.filter(([folder]) => kept.has(folder)).map(([folder, names]) => line(folder, names, 0));
  return `${lines.join("\n")}\n… ${entries.length - kept.size} more folders`;
}

/** Sent with every screenshot while a repository is open: the project map, then its files by folder. */
export function repoDebugMap(index: RepoIndex): string {
  const head = `${index.overview}\n\nFiles by folder:\n`;
  return head + repoTree(index, Math.max(1000, REPO_MAP_LIMIT - head.length));
}

/**
 * File names on screen, with the line when one is shown: "src/lib/db.ts:42", "db.ts(42,13)",
 * "C:\work\app\db.ts:42:7", a webpack path, or Python's `File "/app/db.py", line 42`.
 */
const FILE_TOKEN = /([\w@.~+\-/\\]*[\w@~+\-]\.[A-Za-z][A-Za-z0-9]{0,5})\b(?:[:(](\d{1,6}))?/g;

function fileReferences(term: string): Array<{ file: string; line: number | null }> {
  const references: Array<{ file: string; line: number | null }> = [];
  for (const match of term.matchAll(FILE_TOKEN)) {
    const after = term.slice((match.index ?? 0) + match[0].length);
    const pythonLine = match[2] ? undefined : /^["']?,?\s*line\s+(\d{1,6})/i.exec(after)?.[1];
    references.push({ file: match[1], line: Number(match[2] || pythonLine) || null });
    if (references.length >= 6) break;
  }
  return references;
}

/** The repository files a name on screen means: the same path, or one path ending the other. */
function filesFor(paths: readonly string[], reference: string): string[] {
  const named = reference.replace(/\\/g, "/").replace(/^\/+/, "").replace(/^(?:\.{1,2}\/|~\/)+/, "").toLowerCase();
  if (!named.includes(".")) return [];
  const exact = paths.filter(path => path.toLowerCase() === named);
  if (exact.length) return exact;
  // The screen shows a longer path (absolute, or from a parent folder): the repository path is its end.
  const inside = paths.filter(path => named.endsWith(`/${path.toLowerCase()}`)).sort((a, b) => b.length - a.length);
  if (inside.length) return inside.slice(0, 1);
  // The screen shows a shorter path (a file name, or from a subfolder): it ends a repository path.
  return paths.filter(path => path.toLowerCase().endsWith(`/${named}`)).sort((a, b) => a.length - b.length).slice(0, 2);
}

function lineCountOf(index: RepoIndex, path: string): number {
  let last = 0;
  for (const chunk of index.chunks) if (chunk.path === path && chunk.end > last) last = chunk.end;
  return last;
}

/** Lines from..to of a file, each starting with its number ("42| "), within maxChars. */
function numberedWindow(index: RepoIndex, path: string, from: number, to: number, maxChars: number): RepoCodePiece | null {
  const lines: string[] = []; let first = 0; let last = 0; let size = 0;
  for (const chunk of index.chunks) {
    if (chunk.path !== path || chunk.end < from || chunk.start > to) continue;
    const chunkLines = chunk.text.split("\n");
    for (let at = 0; at < chunkLines.length; at++) {
      const number = chunk.start + at;
      if (number < from || number > to) continue;
      const text = `${number}| ${chunkLines[at]}`;
      if (size + text.length + 1 > maxChars) return lines.length ? { path, start: first, end: last, text: lines.join("\n") } : null;
      if (!first) first = number;
      last = number; size += text.length + 1;
      lines.push(text);
    }
  }
  return lines.length ? { path, start: first, end: last, text: lines.join("\n") } : null;
}

/**
 * The code a bug on screen most likely involves, from the opened repository, for Think mode: around each
 * file and line the error or stack trace names, then the definitions of the functions, classes and
 * components it names, then the code that best matches its words. Within the limits the server keeps.
 */
export function repoDebugCode(index: RepoIndex | null, terms: readonly string[], question = ""): RepoCodePiece[] {
  if (!index || !index.chunks.length) return [];
  const paths = pathsOf(index);
  const wanted: Array<{ path: string; from: number; to: number }> = [];
  const add = (path: string, from: number, to: number) => {
    const start = Math.max(1, from);
    if (to < start) return;
    const near = wanted.find(item => item.path === path && start <= item.to + 5 && to >= item.from - 5);
    if (!near) { wanted.push({ path, from: start, to }); return; }
    const merged = { from: Math.min(near.from, start), to: Math.max(near.to, to) };
    if (merged.to - merged.from <= 140) Object.assign(near, merged);
  };
  for (const term of terms) {
    for (const reference of fileReferences(term)) {
      for (const path of filesFor(paths, reference.file)) {
        if (reference.line) add(path, reference.line - 20, reference.line + 30);
        else add(path, 1, lineCountOf(index, path) <= 100 ? 100 : 40);
      }
    }
  }
  const symbols = new Map<string, RepoSymbol>();
  for (const symbol of index.symbols) if (symbol.kind !== "route" && !symbols.has(symbol.name)) symbols.set(symbol.name, symbol);
  let defined = 0;
  for (const term of terms) {
    for (const word of term.match(/[A-Za-z_$][\w$]{2,}/g) || []) {
      const symbol = symbols.get(word);
      if (!symbol || defined >= 4) continue;
      defined += 1;
      add(symbol.path, symbol.line - 3, symbol.line + 45);
    }
  }
  let matched = 0;
  for (const { chunk, score, matched: words } of rankChunks(index, [...terms, question].join(" "))) {
    if (matched >= 3) break;
    if (words < 2 && score < 6) continue;
    if (wanted.some(item => item.path === chunk.path && chunk.start <= item.to && chunk.end >= item.from)) continue;
    matched += 1;
    add(chunk.path, chunk.start, chunk.end);
  }
  const pieces: RepoCodePiece[] = [];
  let total = 0;
  for (const item of wanted) {
    const room = Math.min(REPO_CODE_LIMITS.pieceChars, REPO_CODE_LIMITS.totalChars - total);
    if (pieces.length >= REPO_CODE_LIMITS.pieces || room < 200) break;
    const piece = numberedWindow(index, item.path, item.from, item.to, room);
    if (!piece) continue;
    pieces.push(piece);
    total += piece.text.length;
  }
  return pieces;
}
