import { deflateRawSync } from "node:zlib";
import { describe, expect, it } from "vitest";
import { cleanKnowledgeChunks, isPersonalQuestion, isReadableText, joinChunks, looksLikeResume, prepareKnowledge, selectEvidence, type KnowledgeChunk } from "@/lib/knowledge-ranker";
import { documentXmlText, extractDocxText } from "@/lib/docx-text";
import { chunkText } from "@/lib/server-supabase";

/** A one-page resume as the upload route stores it: 800-character pieces with 100 characters of overlap. */
const RESUME_TEXT = [
  "Vinod Kumar · Kakinada, Andhra Pradesh · vinod@example.com · github.com/vinod",
  "SUMMARY\nThird-year B.Tech Computer Science student who builds AI products and ships them to real users. Salesforce certified.",
  "EDUCATION\nB.Tech in Computer Science and Engineering, JNTU Kakinada, 2023–2027, CGPA 8.4",
  "SKILLS\nPython, TypeScript, React, Next.js, Node.js, Supabase, PostgreSQL, Apex, Salesforce Lightning, OpenAI API, Electron",
  "PROJECTS\nInterviewWin Live — a live AI interview assistant. Built the Next.js web app and an Electron desktop app that hears interview questions and streams grounded answers in under two seconds. Integrated Razorpay payments and Supabase auth; 1,200 sign-ups in the first month.",
  "AI Resume Maker — a resume builder for Indian students. Generates ATS-friendly resumes from a short form with GPT; React front end, Node API, deployed on Vercel.",
  "EXPERIENCE\nSalesforce Developer Intern, Acme Technologies, May–July 2025. Automated lead routing with Apex triggers and Flows, cutting manual assignment time by 70%. Wrote 40 unit tests to reach 92% coverage.",
  "ACHIEVEMENTS\nWinner, college hackathon 2024 (team of 3) for a campus lost-and-found app. Solved 450+ LeetCode problems.",
].join("\n\n");

function storedChunks(text: string, sourceId = "resume-1", name = "Vinod_Resume.pdf"): KnowledgeChunk[] {
  return chunkText(text, 800, 100).map((piece, index) => ({ id: `${sourceId}-${index + 1}`, source_id: sourceId, source_name: name, text: piece, locator: `Section ${index + 1}` }));
}

/** What uploads stored before the splitter fix: ~100 extra one-character-step scraps of the last lines. */
function legacyChunks(text: string): KnowledgeChunk[] {
  const fixed = storedChunks(text);
  const last = fixed.at(-1)!.text;
  const scraps = Array.from({ length: 100 }, (_, index) => last.slice(last.length - 100 + index));
  return [...fixed, ...scraps.map((piece, index) => ({ id: `scrap-${index}`, source_id: "resume-1", source_name: "Vinod_Resume.pdf", text: piece, locator: `Section ${fixed.length + index + 1}` }))];
}

const JD_TEXT = "Job description: Software Engineer, Payments team. You will design idempotent payment APIs, handle webhook retries, " +
  "and reconcile settlements. Experience with PostgreSQL transactions and queue-based retries is a plus. We value ownership and customer obsession.";

describe("splitting uploaded text", () => {
  it("stops at the end of the text instead of storing scraps of the last lines", () => {
    const pieces = chunkText(RESUME_TEXT, 800, 100);
    expect(pieces.length).toBeLessThanOrEqual(Math.ceil(RESUME_TEXT.length / 600));
    expect(pieces.every(piece => piece.length > 100)).toBe(true);
    expect(pieces.join(" ")).toContain("450+ LeetCode");
  });

  it("keeps short text as one piece", () => {
    expect(chunkText("Short note about Kafka.", 800, 100)).toEqual(["Short note about Kafka."]);
  });
});

describe("cleaning stored pieces", () => {
  it("drops the legacy scraps and keeps each real piece once, in reading order", () => {
    const fixed = storedChunks(RESUME_TEXT);
    const cleaned = cleanKnowledgeChunks([...legacyChunks(RESUME_TEXT)].reverse());
    expect(cleaned.map(chunk => chunk.id)).toEqual(fixed.map(chunk => chunk.id));
  });

  it("skips binary bytes saved as text, and replacement characters", () => {
    const binary = "PK\u0003\u0004\u0014\u0000\u0006\u0000\b\u0000!\u0000ß¤Ò±l\u0001\u0000\u0000\u0094\u0005\u0000\u0000\u0013\u0000\b\u0002[Content_Types].xml ¢\u0004\u0002( \u0000\u0002";
    expect(isReadableText(binary)).toBe(false);
    expect(isReadableText("Resume text with a broken � character")).toBe(false);
    expect(isReadableText("Built a Kafka pipeline.")).toBe(true);
    expect(isReadableText("ok")).toBe(false);
    expect(cleanKnowledgeChunks([{ id: "x", source_id: "doc", source_name: "Resume.docx", text: binary }])).toEqual([]);
  });

  it("keeps within the total size budget", () => {
    const many = Array.from({ length: 50 }, (_, index) => ({ id: `n${index}`, source_id: `s${index}`, source_name: "notes.txt", text: `Note ${index} about distributed systems and caching. `.repeat(20) }));
    const total = cleanKnowledgeChunks(many, { totalChars: 5000 }).reduce((sum, chunk) => sum + chunk.text.length, 0);
    expect(total).toBeLessThanOrEqual(5000);
  });
});

describe("recognising a resume and a personal question", () => {
  it("knows a resume by its name or by its section headings", () => {
    expect(looksLikeResume("Vinod_Resume.pdf", "")).toBe(true);
    expect(looksLikeResume("my-cv.docx", "")).toBe(true);
    expect(looksLikeResume("upload.pdf", RESUME_TEXT)).toBe(true);
    expect(looksLikeResume("payments-jd.txt", JD_TEXT)).toBe(false);
  });

  it.each([
    "Tell me about yourself.", "Can you introduce yourself?", "Walk me through your resume", "What projects have you worked on?",
    "Explain your final year project", "Have you ever used Supabase?", "Why should we hire you?", "What was your role in the internship?",
    "Tell me about a time you handled a conflict in your team.", "What are your strengths?", "Which technologies did you use?",
  ])("treats %s as personal", question => { expect(isPersonalQuestion(question)).toBe(true); });

  it.each(["What is a deadlock?", "Explain the difference between TCP and UDP", "Reverse a linked list", "How does a hash map work?"])("treats %s as technical", question => {
    expect(isPersonalQuestion(question)).toBe(false);
  });
});

describe("choosing evidence for a question", () => {
  const base = prepareKnowledge([...legacyChunks(RESUME_TEXT), ...storedChunks(JD_TEXT, "jd-1", "Payments JD.txt")]);

  it("sends the whole resume, scraps removed, with a personal question that shares no words with it", () => {
    const [first] = selectEvidence(base, "Tell me about yourself");
    expect(first).toMatchObject({ id: "resume:resume-1", locator: "Whole resume", source_name: "Vinod_Resume.pdf" });
    for (const fact of ["Vinod Kumar", "InterviewWin Live", "Apex triggers", "CGPA 8.4", "450+ LeetCode"]) expect(first.text).toContain(fact);
    expect(first.text.length).toBeLessThan(RESUME_TEXT.length + 40);
  });

  it("puts the resume first and adds the job description when a personal question matches it", () => {
    const evidence = selectEvidence(base, "Have you built payment APIs with webhook retries?");
    expect(evidence[0].id).toBe("resume:resume-1");
    expect(evidence.some(item => item.source_id === "jd-1")).toBe(true);
  });

  it("finds the matching passage for a specific question about the resume", () => {
    const [first] = selectEvidence(base, "Explain the AI Resume Maker on Vercel");
    expect(first.text).toContain("AI Resume Maker");
  });

  it("sends nothing for a general technical question the sources do not cover", () => {
    expect(selectEvidence(base, "What is a deadlock?")).toEqual([]);
  });

  it("uses the resume the session marks, even with a plain file name", () => {
    const marked = prepareKnowledge(storedChunks("Ravi. Worked on Kafka pipelines at Flipkart for two years.", "r2", "upload.pdf"), ["r2"]);
    expect(selectEvidence(marked, "Tell me about your experience")[0]).toMatchObject({ id: "resume:r2", locator: "Whole resume" });
  });

  it("keeps a long resume's opening and the parts that match", () => {
    const longText = `${RESUME_TEXT}\n\n${Array.from({ length: 12 }, (_, index) => `PUBLICATION ${index}\nA long paper about compilers and register allocation, number ${index}. `.repeat(3)).join("\n\n")}\n\nVOLUNTEERING\nTaught Python to 60 school students in Kakinada every weekend.`;
    const [first] = selectEvidence(prepareKnowledge(storedChunks(longText)), "Tell me about your volunteering");
    expect(first.locator).toBe("Resume excerpts");
    expect(first.text).toContain("Vinod Kumar");
    expect(first.text).toContain("Taught Python");
    expect(first.text.length).toBeLessThanOrEqual(3600);
  });

  it("returns nothing without knowledge", () => {
    expect(selectEvidence(null, "Tell me about yourself")).toEqual([]);
    expect(selectEvidence(prepareKnowledge([]), "Tell me about yourself")).toEqual([]);
  });

  it("joins neighbouring pieces without repeating their overlap", () => {
    const pieces = storedChunks(RESUME_TEXT);
    const joined = joinChunks(pieces, 10_000);
    expect(joined.split("Salesforce Developer Intern").length).toBe(2);
  });
});

/** A minimal .docx: a zip holding word/document.xml, stored or deflated. */
function docx(xml: string, method: 0 | 8): Uint8Array {
  const name = Buffer.from("word/document.xml");
  const raw = Buffer.from(xml);
  const body = method === 8 ? deflateRawSync(raw) : raw;
  const local = Buffer.alloc(30); local.writeUInt32LE(0x04034b50, 0); local.writeUInt16LE(method, 8); local.writeUInt32LE(body.length, 18); local.writeUInt32LE(raw.length, 22); local.writeUInt16LE(name.length, 26);
  const central = Buffer.alloc(46); central.writeUInt32LE(0x02014b50, 0); central.writeUInt16LE(method, 10); central.writeUInt32LE(body.length, 20); central.writeUInt32LE(raw.length, 24); central.writeUInt16LE(name.length, 28); central.writeUInt32LE(0, 42);
  const centralStart = local.length + name.length + body.length;
  const end = Buffer.alloc(22); end.writeUInt32LE(0x06054b50, 0); end.writeUInt16LE(1, 8); end.writeUInt16LE(1, 10); end.writeUInt32LE(central.length + name.length, 12); end.writeUInt32LE(centralStart, 16);
  return new Uint8Array(Buffer.concat([local, name, body, central, name, end]));
}

const DOCUMENT_XML = `<?xml version="1.0"?><w:document><w:body>
<w:p><w:r><w:t>Vinod Kumar</w:t></w:r></w:p>
<w:p><w:r><w:t xml:space="preserve">Skills: Python, </w:t></w:r><w:r><w:t>React &amp; Apex</w:t></w:r></w:p>
<w:tbl><w:tr><w:tc><w:p><w:r><w:t>B.Tech</w:t></w:r></w:p></w:tc><w:tc><w:p><w:r><w:t>2027</w:t></w:r></w:p></w:tc></w:tr></w:tbl>
<w:p><w:r><w:t>Line one</w:t><w:br/><w:t>Line two</w:t><w:tab/><w:t>tabbed &#8211; dash</w:t></w:r></w:p>
</w:body></w:document>`;

describe("reading .docx uploads", () => {
  it.each([0, 8] as const)("reads paragraphs, tables and breaks (zip method %i)", method => {
    const text = extractDocxText(docx(DOCUMENT_XML, method));
    expect(text).toContain("Vinod Kumar\n");
    expect(text).toContain("Skills: Python, React & Apex");
    expect(text).toContain("Line one\nLine two\ttabbed – dash");
    expect(text).toMatch(/B\.Tech\s+2027/);
    expect(isReadableText(text)).toBe(true);
  });

  it("returns nothing for a file that is not a zip, or has no document body", () => {
    expect(extractDocxText(new TextEncoder().encode("just some text, not a zip"))).toBe("");
    expect(documentXmlText("<w:p></w:p>")).toBe("");
  });
});
