import { numberedLines, REPO_CODE_LIMITS, type RepoCodePiece, type ScreenCode } from "./screen-debug";

const MAX_FILES = 24;
const MAX_LINES_PER_FILE = 3000;
const UNNAMED = "(file name not visible)";

type SeenFile = { path: string; lines: Map<number, string>; loose: string[]; seenAt: number };

/** Whether two names on screen mean the same file: the same path, or one ends the other. */
function sameFile(a: string, b: string): boolean {
  const left = a.toLowerCase(); const right = b.toLowerCase();
  return left === right || left.endsWith(`/${right}`) || right.endsWith(`/${left}`);
}

/**
 * The code the user has shown in this session's screenshots, as the model copied it: numbered lines by
 * their line number, so screenshots of one file taken while scrolling join into one file, and a newer
 * screenshot of a line replaces the older copy. Think mode and later screenshots read from it, so a fix
 * is built on code the user really has, even when the project is only open in a browser.
 */
export class SeenCode {
  private files: SeenFile[] = [];
  private clock = 0;

  get size(): number { return this.files.length; }

  remember(code: readonly ScreenCode[]): void {
    for (const item of code) {
      const name = item.file.replace(/\\/g, "/").replace(/^\.\//, "").trim() || UNNAMED;
      let file = this.files.find(entry => entry.path !== UNNAMED && name !== UNNAMED && sameFile(entry.path, name)) || this.files.find(entry => entry.path === name);
      if (!file) {
        file = { path: name, lines: new Map(), loose: [], seenAt: 0 };
        this.files.push(file);
      } else if (name.length > file.path.length) file.path = name;
      file.seenAt = ++this.clock;
      const loose: string[] = [];
      for (const { line, text } of numberedLines(item.code)) {
        if (line === null) { if (text.trim()) loose.push(text); continue; }
        file.lines.set(line, text);
      }
      if (loose.length) file.loose = loose.slice(0, 80);
      if (file.lines.size > MAX_LINES_PER_FILE) {
        const keep = [...file.lines.keys()].sort((a, b) => a - b).slice(-MAX_LINES_PER_FILE);
        file.lines = new Map(keep.map(line => [line, file.lines.get(line) || ""]));
      }
    }
    if (this.files.length > MAX_FILES) this.files = [...this.files].sort((a, b) => b.seenAt - a.seenAt).slice(0, MAX_FILES);
  }

  /**
   * The remembered code as numbered pieces, within limit characters: the files the search terms or the
   * question name first, then the most recently seen.
   */
  pieces(terms: readonly string[], question = "", limit: number = REPO_CODE_LIMITS.totalChars): RepoCodePiece[] {
    const wanted = [...terms, question].join(" ").toLowerCase();
    const named = (file: SeenFile) => {
      const base = file.path.split("/").pop() || file.path;
      return base !== UNNAMED && wanted.includes(base.toLowerCase().replace(/\.[a-z0-9]+$/, ""));
    };
    const order = [...this.files].sort((a, b) => Number(named(b)) - Number(named(a)) || b.seenAt - a.seenAt);
    const pieces: RepoCodePiece[] = [];
    let total = 0;
    const push = (piece: RepoCodePiece) => {
      const room = Math.min(REPO_CODE_LIMITS.pieceChars, limit - total);
      if (pieces.length >= REPO_CODE_LIMITS.pieces || room < 120) return false;
      const cut = piece.text.lastIndexOf("\n", room);
      const text = piece.text.length > room ? piece.text.slice(0, cut > 0 ? cut : room) : piece.text;
      const last = /^(\d+)\| /.exec(text.slice(text.lastIndexOf("\n") + 1));
      pieces.push({ ...piece, text, end: last && text !== piece.text ? Math.max(piece.start, Number(last[1])) : piece.end });
      total += text.length;
      return true;
    };
    for (const file of order) {
      const numbers = [...file.lines.keys()].sort((a, b) => a - b);
      let run: number[] = [];
      const flush = () => {
        if (!run.length) return true;
        const ok = push({ path: file.path, start: run[0], end: run[run.length - 1], text: run.map(line => `${line}| ${file.lines.get(line)}`).join("\n") });
        run = [];
        return ok;
      };
      for (const line of numbers) {
        if (run.length && line > run[run.length - 1] + 2) { if (!flush()) return pieces; }
        run.push(line);
      }
      if (!flush()) return pieces;
      if (file.loose.length && !push({ path: file.path, start: 1, end: file.loose.length, text: `(line numbers not visible)\n${file.loose.join("\n")}` })) return pieces;
    }
    return pieces;
  }
}
