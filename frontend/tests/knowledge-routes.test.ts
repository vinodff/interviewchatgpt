import { deflateRawSync } from "node:zlib";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

/**
 * Uploads and the knowledge a live session loads, against an in-memory Supabase: resumes must reach
 * answers, unreadable files must say so, and old uploads with tail scraps must still come back clean.
 */
type Row = Record<string, unknown>;
const db = vi.hoisted(() => ({ tables: { sources: [] as Row[], chunks: [] as Row[] } as Record<string, Row[]>, failChunkInsert: false, auth: vi.fn() }));

function table(name: string) {
  const filters: Array<(row: Row) => boolean> = [];
  let limit = Infinity; let deleting = false; let ordered: { column: string; ascending: boolean } | null = null;
  const rows = () => {
    let list = db.tables[name].filter(row => filters.every(test => test(row)));
    if (ordered) { const { column, ascending } = ordered; list = [...list].sort((a, b) => String(a[column]).localeCompare(String(b[column])) * (ascending ? 1 : -1)); }
    return list.slice(0, limit);
  };
  const chain: Record<string, unknown> = {
    select: () => chain,
    eq: (column: string, value: unknown) => { filters.push(row => row[column] === value); return chain; },
    in: (column: string, values: unknown[]) => { filters.push(row => values.includes(row[column])); return chain; },
    order: (column: string, options?: { ascending?: boolean }) => { ordered = { column, ascending: options?.ascending ?? true }; return chain; },
    limit: (count: number) => { limit = count; return chain; },
    delete: () => { deleting = true; return chain; },
    insert: async (value: Row | Row[]) => {
      if (name === "chunks" && db.failChunkInsert) return { error: { message: "insert failed" } };
      db.tables[name].push(...(Array.isArray(value) ? value : [value])); return { error: null };
    },
    then: (resolve: (value: unknown) => void) => {
      if (deleting) { const gone = new Set(rows()); db.tables[name] = db.tables[name].filter(row => !gone.has(row)); resolve({ error: null }); return; }
      resolve({ data: rows(), error: null });
    },
  };
  return chain;
}

vi.mock("../lib/server-supabase", async importOriginal => ({
  ...await importOriginal<typeof import("../lib/server-supabase")>(),
  getServerSupabase: () => ({ from: table }),
  getAuthenticatedUser: db.auth,
}));
import { GET, POST } from "../app/api/[...path]/route";

const route = (path: string) => ({ params: Promise.resolve({ path: path.split("?")[0].split("/") }) });
const headers = () => ({ "X-InterviewPilot": "1", "x-real-ip": `kb-${Math.random()}` });
const get = (path: string) => GET(new NextRequest(`https://workspace.test/api/${path}`, { headers: headers() }), route(path));
function upload(name: string, body: BlobPart, type: string) {
  const form = new FormData(); form.append("file", new File([body], name, { type }));
  return POST(new NextRequest("https://workspace.test/api/sources/upload", { method: "POST", headers: headers(), body: form }), route("sources/upload"));
}

const RESUME = "Vinod Kumar\nEDUCATION\nB.Tech Computer Science, JNTU Kakinada, 2027\nSKILLS\nPython, React, Supabase, Apex\n\n" +
  "PROJECTS\nInterviewWin Live: a live AI interview assistant with a Next.js web app and an Electron desktop app. ".repeat(6) +
  "\n\nEXPERIENCE\nSalesforce Developer Intern at Acme: automated lead routing with Apex triggers, cutting assignment time by 70%. ".repeat(5);

function docx(xml: string): Uint8Array<ArrayBuffer> {
  const name = Buffer.from("word/document.xml"); const raw = Buffer.from(xml); const body = deflateRawSync(raw);
  const local = Buffer.alloc(30); local.writeUInt32LE(0x04034b50, 0); local.writeUInt16LE(8, 8); local.writeUInt32LE(body.length, 18); local.writeUInt32LE(raw.length, 22); local.writeUInt16LE(name.length, 26);
  const central = Buffer.alloc(46); central.writeUInt32LE(0x02014b50, 0); central.writeUInt16LE(8, 10); central.writeUInt32LE(body.length, 20); central.writeUInt32LE(raw.length, 24); central.writeUInt16LE(name.length, 28);
  const end = Buffer.alloc(22); end.writeUInt32LE(0x06054b50, 0); end.writeUInt16LE(1, 8); end.writeUInt16LE(1, 10); end.writeUInt32LE(central.length + name.length, 12); end.writeUInt32LE(local.length + name.length + body.length, 16);
  const bytes = Buffer.concat([local, name, body, central, name, end]);
  const copy = new Uint8Array(new ArrayBuffer(bytes.length)); copy.set(bytes); return copy;
}

beforeEach(() => {
  db.tables = { sources: [], chunks: [] }; db.failChunkInsert = false;
  vi.stubEnv("NEXT_PUBLIC_WORKSPACE_MODE", "backend"); vi.stubEnv("BACKEND_INTERNAL_URL", "");
  db.auth.mockResolvedValue({ authId: "user-a", token: "t", user: { id: "user-a" } });
});
afterEach(() => { vi.unstubAllEnvs(); });

describe("uploading a source", () => {
  it("stores a text resume in a few whole pieces, with no tail scraps", async () => {
    const response = await upload("resume.txt", RESUME, "text/plain");
    expect(response.status).toBe(201);
    const chunks = db.tables.chunks;
    expect(chunks.length).toBe(Math.ceil(RESUME.length / 700) || 1);
    expect(chunks.every(chunk => String(chunk.text).length > 100)).toBe(true);
    expect(db.tables.sources[0]).toMatchObject({ name: "resume.txt", status: "ready", chunk_count: chunks.length });
  });

  it("reads the text of a .docx instead of storing the zip's bytes", async () => {
    const xml = `<w:document><w:body>${RESUME.split("\n").map(line => `<w:p><w:r><w:t>${line}</w:t></w:r></w:p>`).join("")}</w:body></w:document>`;
    const response = await upload("Vinod_CV.docx", docx(xml), "application/vnd.openxmlformats-officedocument.wordprocessingml.document");
    expect(response.status).toBe(201);
    const text = db.tables.chunks.map(chunk => chunk.text).join(" ");
    expect(text).toContain("Vinod Kumar"); expect(text).toContain("Apex triggers"); expect(text).not.toContain("PK");
    expect(db.tables.sources[0]).toMatchObject({ kind: "docx" });
  });

  it("refuses a file with no readable text, and saves nothing", async () => {
    const binary = Uint8Array.from(Array.from({ length: 4000 }, (_, index) => (index * 37) % 256));
    const response = await upload("photo.txt", binary, "text/plain");
    expect(response.status).toBe(422);
    expect((await response.json()).detail).toMatch(/No text could be read/);
    expect((await upload("old.doc", "anything at all here, long enough to pass", "application/msword")).status).toBe(422);
    expect(db.tables.sources).toEqual([]); expect(db.tables.chunks).toEqual([]);
  });

  it("removes the source again when its text cannot be saved", async () => {
    db.failChunkInsert = true;
    expect((await upload("resume.txt", RESUME, "text/plain")).status).toBe(500);
    expect(db.tables.sources).toEqual([]);
  });
});

describe("listing sources", () => {
  it("shows a source saved with no text as failed, so it is not picked as the resume", async () => {
    db.tables.sources.push({ id: "11111111-1111-4111-8111-111111111111", user_id: "user-a", name: "scan.pdf", status: "ready", chunk_count: 0, created_at: "2026-12-04" });
    const [source] = await (await get("sources")).json();
    expect(source).toMatchObject({ name: "scan.pdf", status: "failed" });
    expect(source.error).toMatch(/No text could be read/);
  });
});

describe("knowledge for a live session", () => {
  const RESUME_ID = "22222222-2222-4222-8222-222222222222";
  const NOTES_ID = "33333333-3333-4333-8333-333333333333";
  beforeEach(() => {
    db.tables.sources.push(
      { id: RESUME_ID, user_id: "user-a", name: "Vinod_Resume.pdf", created_at: "2026-12-12" },
      { id: NOTES_ID, user_id: "user-a", name: "notes.txt", created_at: "2026-12-10" },
      { id: "44444444-4444-4444-8444-444444444444", user_id: "user-b", name: "Someone_Else_Resume.pdf", created_at: "2026-12-11" },
    );
    const last = "EXPERIENCE: Salesforce Developer Intern at Acme, automated lead routing with Apex triggers and Flows, cut assignment time by 70%.";
    const pieces = ["Vinod Kumar. EDUCATION B.Tech Computer Science 2027. SKILLS Python, React, Supabase.", "PROJECTS: InterviewWin Live, a live AI interview assistant built with Next.js and Electron.", last];
    // An upload from before the splitter fix: the real pieces, then ~100 scraps of the last lines.
    const legacy = [...pieces, ...Array.from({ length: 100 }, (_, index) => last.slice(index))];
    legacy.forEach((text, index) => db.tables.chunks.push({ id: `c${index}`, user_id: "user-a", source_id: RESUME_ID, project_id: null, text, locator: `Section ${index + 1}` }));
    db.tables.chunks.push({ id: "n1", user_id: "user-a", source_id: NOTES_ID, project_id: null, text: "Kafka consumer groups rebalance when a member joins or leaves.", locator: "Section 1" });
    db.tables.chunks.push({ id: "x1", user_id: "user-b", source_id: "44444444-4444-4444-8444-444444444444", project_id: null, text: "Another person's private resume text.", locator: "Section 1" });
  });

  it("returns only the selected sources' readable pieces, each once, with their names", async () => {
    const chunks = await (await get(`knowledge/chunks?sources=${RESUME_ID}`)).json();
    expect(chunks.map((chunk: { id: string }) => chunk.id)).toEqual(["c0", "c1", "c2"]);
    expect(chunks[0]).toMatchObject({ source_id: RESUME_ID, source_name: "Vinod_Resume.pdf" });
  });

  it("returns all of the user's sources, and never another user's", async () => {
    const chunks: Array<{ text: string }> = await (await get("knowledge/chunks")).json();
    expect(chunks.map(chunk => chunk.text).join(" ")).toContain("Kafka");
    expect(chunks.map(chunk => chunk.text).join(" ")).not.toContain("Another person");
  });

  it("answers a search for a personal question with the whole resume", async () => {
    const [first] = await (await get(`knowledge/search?q=${encodeURIComponent("Tell me about yourself")}`)).json();
    expect(first).toMatchObject({ id: `resume:${RESUME_ID}`, locator: "Whole resume" });
    expect(first.text).toContain("InterviewWin Live"); expect(first.text).toContain("Apex triggers");
  });

  it("needs sign-in", async () => {
    db.auth.mockResolvedValue(null);
    expect(await (await get("knowledge/chunks")).json()).toEqual([]);
  });
});
