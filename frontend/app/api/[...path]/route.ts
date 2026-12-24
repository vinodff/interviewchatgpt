import { NextRequest, NextResponse } from "next/server";
import { AnswerStoppedError, generateAnswer } from "@/lib/server-answer";
import { openAIKey } from "@/lib/openai";
import { proxyBackend } from "@/lib/server-proxy";
import { isBrowserWorkspace } from "@/lib/workspace-mode";
import { sanitizeInterviewContext } from "@/lib/interview-memory";
import { transcribeMicrophone, validMicrophoneWav } from "@/lib/server-transcription";
import { createSpeechTicket } from "@/lib/server-streaming-speech";
import { SPEECH_SERVICE_UNAVAILABLE, validSpeechLanguages } from "@/lib/streaming-speech-config";
import { discussionResponse, sessionDebrief } from "@/lib/server-coach";
import { sanitizeDebriefRequest } from "@/lib/debrief";
import { extractDocxText } from "@/lib/docx-text";
import { cleanKnowledgeChunks, isReadableText, KNOWLEDGE_LIMITS, prepareKnowledge, selectEvidence, type KnowledgeChunk } from "@/lib/knowledge-ranker";
import {
  chunkText,
  clearSessionCookie,
  formatUserResponse,
  getAuthenticatedUser,
  getServerSupabase,
  setSessionCookie
} from "@/lib/server-supabase";
import { addUsageSeconds, chargeSession, type BillableSession } from "@/lib/session-usage";
import { analyzeScreen, MAX_SCREEN_IMAGE_BASE64, validScreenImages } from "@/lib/server-analyze";
import { sanitizeRepoCode, sanitizeThink } from "@/lib/screen-debug";
import { MAX_SCREEN_PARTS } from "@/lib/screen-parts";
import { MCQ_SECONDS_PER_SCREENSHOT } from "@/lib/desktop-setup";
import { queueWelcomeIfNew } from "@/lib/email-sender";

export const maxDuration = 30;
const json = (body: unknown, status = 200) => NextResponse.json(body, { status, headers: { "Cache-Control": "no-store" } });
const limits = new Map<string, { count: number; expires: number }>();

type LimitKind = "answer" | "audio" | "ticket" | "analyze" | "think" | "coach";
/** "think": Think mode passes on screenshots, which reason at length: each also counts as an analyze. */
const LIMIT_PER_MINUTE: Record<LimitKind, number> = { answer: 30, audio: 60, ticket: 4, analyze: 8, think: 4, coach: 12 };
const LIVE_ROUTES = ["live/answer", "live/discussion", "live/transcribe", "live/speech-ticket", "live/analyze", "live/debrief"];
/** The debrief calls the AI outside a live session: signed in, limited per account. */
const COACH_ROUTES = ["live/debrief"];
const BODY_LIMIT: Record<string, number> = { "live/speech-ticket": 2048, "live/transcribe": 400000, "live/analyze": MAX_SCREEN_IMAGE_BASE64 + 200000, "live/debrief": 64000 };
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function limitKind(path: string): LimitKind {
  return path === "live/transcribe" ? "audio" : path === "live/speech-ticket" ? "ticket" : path === "live/analyze" ? "analyze" : COACH_ROUTES.includes(path) ? "coach" : "answer";
}

/** Per-minute limit by client address, or by account when `account` is given (headers can't spoof that). */
function limited(request: NextRequest, kind: LimitKind, account?: string): boolean {
  const now = Date.now();
  for (const [key, value] of limits) if (value.expires <= now) limits.delete(key);
  const key = `${kind}:${account ? `account:${account}` : request.headers.get("x-real-ip") || request.headers.get("x-forwarded-for")?.split(",")[0] || "unknown"}`;
  const value = limits.get(key) || { count: 0, expires: now + 60000 };
  if (limits.size >= 1000 && !limits.has(key)) return true;
  value.count++; limits.set(key, value);
  return value.count > LIMIT_PER_MINUTE[kind];
}

/** Optional `sources=` filter for knowledge search: at most 20 well-formed ids, otherwise ignored. */
function sourceFilter(value: string | null): string[] | null {
  if (!value) return null;
  const ids = value.split(",").map(id => id.trim()).filter(id => UUID.test(id)).slice(0, 20);
  return ids.length ? ids : null;
}

/** The readable text of a user's sources (the given ones, or their newest), each piece once, with its source name. */
async function loadKnowledge(supabase: NonNullable<ReturnType<typeof getServerSupabase>>, userId: string, onlySources: string[] | null): Promise<KnowledgeChunk[]> {
  let sourceQuery = supabase.from("sources").select("id, name, created_at").eq("user_id", userId).order("created_at", { ascending: false }).limit(KNOWLEDGE_LIMITS.sources);
  if (onlySources) sourceQuery = sourceQuery.in("id", onlySources);
  const { data: sources } = await sourceQuery;
  if (!sources?.length) return [];
  const lists = await Promise.all(sources.map(source => supabase.from("chunks").select("id, source_id, project_id, text, locator")
    .eq("user_id", userId).eq("source_id", source.id).limit(KNOWLEDGE_LIMITS.chunksPerSource)));
  const chunks = lists.flatMap((list, index) => (list.data || []).map(chunk => ({
    id: String(chunk.id), source_id: String(chunk.source_id), project_id: chunk.project_id ?? null, source_name: String(sources[index].name || "Uploaded source"),
    text: String(chunk.text || ""), locator: String(chunk.locator || ""),
  })));
  return cleanKnowledgeChunks(chunks);
}

async function handle(request: NextRequest, { params }: { params: Promise<{ path: string[] }> }) {
  const { path: segments } = await params;
  const path = segments.join("/");

  // If a dedicated Python FastAPI backend is running and configured, proxy non-browser requests to it.
  if (!isBrowserWorkspace() && process.env.BACKEND_INTERNAL_URL) {
    return proxyBackend(request, segments);
  }

  // In pure browser workspace mode, data is kept locally on device.
  if (isBrowserWorkspace()) {
    if (request.method === "GET" && path === "health") {
      return json({ status: "ok", database: "this browser", redis: "not used", ai_configured: Boolean(openAIKey()), billing_configured: false });
    }
    if (![...LIVE_ROUTES, "provider/check"].includes(path)) {
      return json({ detail: "Browser workspace data is stored on this device. This server route is unavailable." }, 404);
    }
  }

  const serverSupabase = getServerSupabase();

  // 1. Health check
  if (request.method === "GET" && path === "health") {
    return json({
      status: "ok",
      database: serverSupabase ? "Supabase PostgreSQL" : "this browser",
      redis: "not used",
      ai_configured: Boolean(openAIKey()),
      billing_configured: true
    });
  }

  // 2. Auth routes
  if (request.method === "GET" && path === "auth/me") {
    if (!serverSupabase) {
      return json({ detail: "Sign in is required or your credentials were not accepted." }, 401);
    }
    const auth = await getAuthenticatedUser(request);
    if (!auth) return json({ detail: "Sign in is required or your credentials were not accepted." }, 401);
    return json(auth.user);
  }

  if (path === "auth/logout") {
    const response = json({ ok: true });
    clearSessionCookie(response);
    return response;
  }

  if (request.method === "POST" && path === "auth/supabase-session") {
    if (!serverSupabase) return json({ detail: "Supabase authentication is not configured." }, 503);
    let body: Record<string, unknown> = {};
    try { body = await request.json(); } catch { /* ignore */ }
    const token = typeof body?.access_token === "string" ? body.access_token.trim() : "";
    if (!token) return json({ detail: "A valid Supabase access token is required." }, 400);
    const { data: { user: authUser }, error } = await serverSupabase.auth.getUser(token);
    if (error || !authUser) return json({ detail: "Invalid Supabase session token." }, 401);
    let { data: userRow } = await serverSupabase.from("users").select("*").eq("id", authUser.id).maybeSingle();
    if (!userRow && authUser.email && Boolean(authUser.email_confirmed_at)) {
      const { data: byEmail } = await serverSupabase.from("users").select("*").eq("email", authUser.email).maybeSingle();
      if (byEmail) userRow = byEmail;
    }
    if (!userRow) {
      const name = authUser.user_metadata?.full_name || authUser.user_metadata?.name || authUser.email?.split("@")[0] || "User";
      const { data: created } = await serverSupabase.from("users").insert({
        id: authUser.id,
        email: authUser.email || "",
        name,
        password_hash: "supabase_oauth",
        plan: "free",
        credit_seconds: 0,
        profile: {},
        preferences: {},
        created_at: new Date().toISOString(),
      }).select().single();
      userRow = created;
    }
    if (!userRow) return json({ detail: "Could not create user record." }, 500);
    // A brand-new account gets its welcome email after this response. (Supabase usually makes the
    // users row itself on sign-up, so "new" is judged by the account's age, not by this insert.)
    // The same name as verifySupabaseUser gives, so a second request's send is the identical, deduplicated one.
    const welcomeName = authUser.user_metadata?.full_name || authUser.user_metadata?.name || authUser.email?.split("@")[0] || "";
    queueWelcomeIfNew(serverSupabase, { id: authUser.id, email: authUser.email || "", name: welcomeName, created_at: authUser.created_at, app_metadata: authUser.app_metadata });
    const userObj = await formatUserResponse(serverSupabase, userRow);
    const response = json(userObj);
    setSessionCookie(response, token);
    return response;
  }

  // 3. User profile & preferences
  if (request.method === "PATCH" && path === "profile") {
    if (!serverSupabase) return json({ detail: "Sign in is required." }, 401);
    const auth = await getAuthenticatedUser(request);
    if (!auth) return json({ detail: "Sign in is required." }, 401);
    let body: Record<string, unknown> = {};
    try { body = await request.json(); } catch { /* ignore */ }
    const updates: Record<string, unknown> = {};
    if (typeof body.name === "string" && body.name.trim()) updates.name = body.name.trim();
    if (typeof body.phone === "string") updates.phone = body.phone.trim();
    if (typeof body.github_username === "string") updates.github_username = body.github_username.trim();
    if (body.preferences && typeof body.preferences === "object") {
      const { data: userRow } = await serverSupabase.from("users").select("preferences").eq("id", auth.authId).single();
      updates.preferences = { ...((userRow?.preferences as Record<string, unknown>) || {}), ...(body.preferences as Record<string, unknown>) };
    }
    const { data: updatedUser } = await serverSupabase.from("users").update(updates).eq("id", auth.authId).select().single();
    if (!updatedUser) return json({ detail: "Could not update user." }, 500);
    const formatted = await formatUserResponse(serverSupabase, updatedUser);
    return json(formatted);
  }

  // 4. Projects routes
  if (path === "projects") {
    if (request.method === "GET") {
      if (!serverSupabase) return json([]);
      const auth = await getAuthenticatedUser(request);
      if (!auth) return json([]);
      const { data } = await serverSupabase.from("projects").select("*").eq("user_id", auth.authId).order("created_at", { ascending: false });
      return json((data || []).map(p => ({
        id: p.id,
        name: p.name,
        description: p.description || "",
        analysis: p.analysis || {},
        source_count: 0,
        created_at: p.created_at,
      })));
    }
    if (request.method === "POST") {
      if (!serverSupabase) return json({ detail: "Sign in is required." }, 401);
      const auth = await getAuthenticatedUser(request);
      if (!auth) return json({ detail: "Sign in is required." }, 401);
      const body = await request.json().catch(() => ({}));
      const name = typeof body?.name === "string" ? body.name.trim() : "";
      if (!name) return json({ detail: "Project name is required." }, 422);
      const newProj = {
        id: crypto.randomUUID(),
        user_id: auth.authId,
        name,
        description: typeof body?.description === "string" ? body.description.trim() : "",
        analysis: {},
        created_at: new Date().toISOString()
      };
      const { data, error } = await serverSupabase.from("projects").insert(newProj).select().single();
      if (error || !data) return json({ detail: "Could not create project." }, 500);
      return json({ id: data.id, name: data.name, description: data.description, analysis: data.analysis, source_count: 0, created_at: data.created_at }, 201);
    }
  }

  if (request.method === "DELETE" && segments[0] === "projects" && segments.length === 2) {
    if (!serverSupabase) return json({ ok: true });
    const auth = await getAuthenticatedUser(request);
    if (!auth) return json({ detail: "Sign in is required." }, 401);
    const projectId = segments[1];
    await serverSupabase.from("sources").delete().eq("project_id", projectId).eq("user_id", auth.authId);
    await serverSupabase.from("projects").delete().eq("id", projectId).eq("user_id", auth.authId);
    return json({ ok: true });
  }

  // 5. Sources routes
  if (path === "sources") {
    if (request.method === "GET") {
      if (!serverSupabase) return json([]);
      const auth = await getAuthenticatedUser(request);
      if (!auth) return json([]);
      const { data } = await serverSupabase.from("sources").select("*").eq("user_id", auth.authId).order("created_at", { ascending: false });
      return json((data || []).map(s => ({
        id: s.id,
        project_id: s.project_id || null,
        name: s.name,
        kind: s.kind || "document",
        // An upload whose text could not be read has no pieces to search: show it as failed, not ready.
        status: (s.chunk_count ?? 0) === 0 && (s.status || "ready") === "ready" ? "failed" : s.status || "ready",
        error: (s.chunk_count ?? 0) === 0 && (s.status || "ready") === "ready" ? "No text could be read from this file. Upload a text PDF, .docx or .txt version." : s.error || null,
        chunk_count: s.chunk_count || 0,
        created_at: s.created_at,
      })));
    }
  }

  if (request.method === "POST" && path === "sources/upload") {
    if (!serverSupabase) return json({ detail: "Sign in is required." }, 401);
    const auth = await getAuthenticatedUser(request);
    if (!auth) return json({ detail: "Sign in is required." }, 401);
    let formData: FormData;
    try { formData = await request.formData(); } catch { return json({ detail: "Multipart form data is required." }, 400); }
    const file = formData.get("file") as File | null;
    const projectId = (formData.get("project_id") as string | null) || null;
    if (!file) return json({ detail: "No file was uploaded." }, 422);
    const fileName = file.name || "resume.txt";
    const ext = fileName.split(".").pop()?.toLowerCase() || "txt";
    let extractedText = "";
    if (ext === "pdf" || file.type === "application/pdf") {
      try {
        const { extractText } = await import("unpdf");
        const buffer = await file.arrayBuffer();
        const res = await extractText(new Uint8Array(buffer));
        extractedText = Array.isArray(res.text) ? res.text.join("\n\n") : (res.text || "");
      } catch (e) {
        console.warn("PDF extraction warning:", e);
      }
    }
    if (!extractedText && (ext === "docx" || file.type === "application/vnd.openxmlformats-officedocument.wordprocessingml.document")) {
      try { extractedText = extractDocxText(await file.arrayBuffer()); } catch (e) { console.warn("DOCX extraction warning:", e); }
    }
    if (!extractedText && !["pdf", "docx", "doc"].includes(ext)) {
      try { extractedText = await file.text(); } catch { extractedText = ""; }
    }
    const cleaned = extractedText.replace(/[\x00-\x08\x0B\x0C\x0E-\x1F\x7F-\x9F\uFFFD]/g, " ").replace(/[ \t]{2,}/g, " ").replace(/\n{3,}/g, "\n\n").trim();
    // Scanned PDFs and binary files have no readable text: say so instead of saving an empty "ready" source.
    const junk = (extractedText.match(/[\x00-\x08\x0B\x0C\x0E-\x1F\x7F-\x9F\uFFFD]/g) || []).length;
    if (junk > extractedText.length * 0.05 || !isReadableText(cleaned) || cleaned.length < 40) {
      return json({ detail: "No text could be read from this file. If it is a scanned PDF, upload a text PDF, .docx or .txt version." }, 422);
    }
    const chunks = chunkText(cleaned, 800, 100);
    const sourceId = crypto.randomUUID();
    const kind = ext === "pdf" ? "pdf" : ext === "docx" ? "docx" : "document";
    const newSource = {
      id: sourceId,
      user_id: auth.authId,
      project_id: projectId,
      name: fileName,
      kind,
      mime_type: file.type || "text/plain",
      storage_path: "",
      url: "",
      sha256: "",
      status: "ready",
      error: null,
      chunk_count: chunks.length,
      attempts: 1,
      analysis: {},
      created_at: new Date().toISOString()
    };
    const { error: srcErr } = await serverSupabase.from("sources").insert(newSource);
    if (srcErr) {
      console.error("Sources insert error:", srcErr);
      return json({ detail: srcErr.message || "Could not save source." }, 500);
    }
    if (chunks.length > 0) {
      const chunkRows = chunks.map((chunk, i) => ({
        id: crypto.randomUUID(),
        user_id: auth.authId,
        source_id: sourceId,
        project_id: projectId,
        text: chunk,
        locator: `Section ${i + 1}`,
        verified_contribution: false,
        metadata_json: {}
      }));
      for (let i = 0; i < chunkRows.length; i += 50) {
        const { error: chunkError } = await serverSupabase.from("chunks").insert(chunkRows.slice(i, i + 50));
        if (chunkError) {
          // A source without its text would look ready but never reach an answer.
          console.error("Chunks insert error:", chunkError);
          await serverSupabase.from("chunks").delete().eq("source_id", sourceId).eq("user_id", auth.authId);
          await serverSupabase.from("sources").delete().eq("id", sourceId).eq("user_id", auth.authId);
          return json({ detail: "Could not save this file's text. Try again." }, 500);
        }
      }
    }
    return json({
      id: sourceId,
      project_id: projectId,
      name: fileName,
      kind,
      status: "ready",
      error: null,
      chunk_count: chunks.length,
      created_at: newSource.created_at
    }, 201);
  }

  if (request.method === "POST" && segments[0] === "sources" && segments[2] === "retry") {
    return json({ ok: true });
  }

  if (request.method === "DELETE" && segments[0] === "sources" && segments.length === 2) {
    if (!serverSupabase) return json({ ok: true });
    const auth = await getAuthenticatedUser(request);
    if (!auth) return json({ detail: "Sign in is required." }, 401);
    const sourceId = segments[1];
    await serverSupabase.from("chunks").delete().eq("source_id", sourceId).eq("user_id", auth.authId);
    await serverSupabase.from("sources").delete().eq("id", sourceId).eq("user_id", auth.authId);
    return json({ ok: true });
  }

  // 6. Sessions routes
  if (path === "sessions") {
    if (request.method === "GET") {
      if (!serverSupabase) return json([]);
      const auth = await getAuthenticatedUser(request);
      if (!auth) return json([]);
      const { data } = await serverSupabase.from("live_sessions").select("*").eq("user_id", auth.authId).order("created_at", { ascending: false }).limit(100);
      return json((data || []).map(s => ({
        id: s.id,
        title: s.title,
        status: s.status,
        audio_mode: s.audio_mode,
        retention: s.retention,
        created_at: s.created_at,
        ended_at: s.ended_at,
        summary: s.summary || "",
        metrics: s.metrics || {},
      })));
    }
    if (request.method === "POST") {
      let body: Record<string, unknown> = {};
      try { body = await request.json(); } catch { /* ignore */ }
      if (!serverSupabase) return json({ detail: "Live sessions are unavailable." }, 503);
      const auth = await getAuthenticatedUser(request);
      if (!auth) return json({ detail: "Sign in is required." }, 401);
      const sessionId = crypto.randomUUID();
      const sessionData = {
        id: sessionId,
        user_id: auth.authId,
        title: typeof body?.title === "string" && body.title.trim() ? body.title.trim() : "Live conversation",
        status: "created",
        audio_mode: body?.audio_mode === "tab" ? "tab" : "microphone",
        retention: body?.retention !== false,
        consent_at: new Date().toISOString(),
        created_at: new Date().toISOString(),
        billed_seconds: 0,
        summary: "",
        metrics: {}
      };
      const { data, error } = await serverSupabase.from("live_sessions").insert(sessionData).select().single();
      if (error || !data) return json({ detail: "Could not start a live session." }, 500);
      return json(data, 201);
    }
  }

  if (segments[0] === "sessions" && segments.length === 2) {
    if (request.method === "GET") {
      if (!serverSupabase) return json({ detail: "Session not found." }, 404);
      const auth = await getAuthenticatedUser(request);
      if (!auth) return json({ detail: "Sign in is required." }, 401);
      const sessionId = segments[1];
      const { data: session } = await serverSupabase.from("live_sessions").select("*").eq("id", sessionId).eq("user_id", auth.authId).maybeSingle();
      if (!session) return json({ detail: "Session not found." }, 404);
      const { data: turns } = await serverSupabase.from("turns").select("*").eq("session_id", sessionId).order("created_at", { ascending: true }).limit(500);
      return json({
        id: session.id,
        title: session.title,
        status: session.status,
        audio_mode: session.audio_mode,
        retention: session.retention,
        created_at: session.created_at,
        ended_at: session.ended_at,
        summary: session.summary || "",
        metrics: session.metrics || {},
        turns: (turns || []).map(t => ({
          id: t.id,
          role: t.role,
          text: t.text,
          question: t.question,
          answer: t.answer,
          evidence: t.evidence || [],
          created_at: t.created_at
        }))
      });
    }
    if (request.method === "DELETE") {
      if (!serverSupabase) return json({ ok: true });
      const auth = await getAuthenticatedUser(request);
      if (!auth) return json({ detail: "Sign in is required." }, 401);
      const sessionId = segments[1];
      // Only the owner's session, and only its turns: never delete turns by a session id alone.
      const { data: owned } = await serverSupabase.from("live_sessions").select("id").eq("id", sessionId).eq("user_id", auth.authId).maybeSingle();
      if (!owned) return json({ detail: "Session not found." }, 404);
      await serverSupabase.from("turns").delete().eq("session_id", sessionId);
      await serverSupabase.from("live_sessions").delete().eq("id", sessionId).eq("user_id", auth.authId);
      return json({ ok: true });
    }
  }

  // Live minute heartbeat: bills time since the last beat (server clock, capped) and returns updated minutes.
  if (request.method === "POST" && segments[0] === "sessions" && segments[2] === "usage") {
    if (!serverSupabase) return json({ detail: "Live sessions are unavailable." }, 503);
    const auth = await getAuthenticatedUser(request);
    if (!auth) return json({ detail: "Sign in is required." }, 401);
    const { data: session } = await serverSupabase.from("live_sessions").select("*").eq("id", segments[1]).eq("user_id", auth.authId).maybeSingle();
    if (!session) return json({ detail: "Session not found." }, 404);
    const { charged } = await chargeSession(serverSupabase, session as BillableSession, auth.user.id);
    const { data: row } = await serverSupabase.from("users").select("*").eq("id", auth.user.id).maybeSingle();
    const user = row ? await formatUserResponse(serverSupabase, row) : auth.user;
    return json({ charged_seconds: charged, user });
  }

  if (request.method === "POST" && segments[0] === "sessions" && segments[2] === "stop") {
    if (!serverSupabase) return json({ detail: "Live sessions are unavailable." }, 503);
    const auth = await getAuthenticatedUser(request);
    if (!auth) return json({ detail: "Sign in is required." }, 401);
    const sessionId = segments[1];
    // Bill the last few seconds since the final heartbeat before closing the session.
    const { data: live } = await serverSupabase.from("live_sessions").select("*").eq("id", sessionId).eq("user_id", auth.authId).maybeSingle();
    if (live) await chargeSession(serverSupabase, live as BillableSession, auth.user.id);
    const { data } = await serverSupabase.from("live_sessions").update({ status: "ended", ended_at: new Date().toISOString() }).eq("id", sessionId).eq("user_id", auth.authId).select().maybeSingle();
    if (!data) return json({ detail: "Session not found." }, 404);
    return json(data);
  }

  if (request.method === "POST" && segments[0] === "sessions" && segments[2] === "turn") {
    if (!serverSupabase) return json({ detail: "Live sessions are unavailable." }, 503);
    const auth = await getAuthenticatedUser(request);
    if (!auth) return json({ detail: "Sign in is required." }, 401);
    const sessionId = segments[1];
    let body: Record<string, unknown> = {};
    try { body = await request.json(); } catch { /* ignore */ }
    // The session must belong to the caller before a turn may be appended to it.
    const { data: ownedSession } = await serverSupabase.from("live_sessions").select("id, retention").eq("id", sessionId).eq("user_id", auth.authId).maybeSingle();
    if (!ownedSession) return json({ detail: "Session not found." }, 404);
    // The user chose not to keep this session: accept the turn but store nothing.
    if (ownedSession.retention === false) return json({ ok: true, stored: false }, 202);
    const turnRow = {
      // turns.id is unique across every session and user, so a per-session label such as "gen_3" collided and the save failed.
      id: typeof body.id === "string" && UUID.test(body.id) ? body.id : crypto.randomUUID(),
      session_id: sessionId,
      role: typeof body.role === "string" ? body.role : "unknown",
      text: typeof body.text === "string" ? body.text : "",
      question: typeof body.question === "string" ? body.question : "",
      answer: typeof body.answer === "string" ? body.answer : "",
      evidence: Array.isArray(body.evidence) ? body.evidence : [],
      latency_ms: typeof body.latency_ms === "number" ? body.latency_ms : null,
      created_at: typeof body.created_at === "string" ? body.created_at : new Date().toISOString()
    };
    const { error } = await serverSupabase.from("turns").insert(turnRow);
    if (error) return json({ detail: "Could not save this turn." }, 500);
    return json({ ok: true }, 201);
  }

  // 7. Knowledge: a session loads its sources once (knowledge/chunks) and ranks them per question in the
  // browser. knowledge/search ranks on the server for callers that ask per question.
  if (request.method === "GET" && (path === "knowledge/chunks" || path === "knowledge/search")) {
    if (!serverSupabase) return json([]);
    const auth = await getAuthenticatedUser(request);
    if (!auth) return json([]);
    const searchParams = new URL(request.url).searchParams;
    const query = searchParams.get("q") || "";
    if (path === "knowledge/search" && !query.trim()) return json([]);
    const chunks = await loadKnowledge(serverSupabase, auth.authId, sourceFilter(searchParams.get("sources")));
    if (path === "knowledge/chunks") return json(chunks);
    return json(selectEvidence(prepareKnowledge(chunks), query.slice(0, 4000), 5));
  }

  // 8. Live AI routes: live/answer, live/transcribe, live/speech-ticket, provider/check
  if (![...LIVE_ROUTES, "provider/check"].includes(path)) {
    return json({ detail: "This server route is unavailable." }, 404);
  }

  let trustedOrigin = true;
  const origin = request.headers.get("origin");
  if (origin) {
    try { trustedOrigin = new URL(origin).host === (request.headers.get("x-forwarded-host") || request.headers.get("host") || new URL(request.url).host); }
    catch { trustedOrigin = false; }
  }
  if (request.headers.get("X-InterviewPilot") !== "1" || request.headers.get("sec-fetch-site") === "cross-site" || !trustedOrigin) {
    return json({ detail: "Open the workspace on this site to use the AI service." }, 403);
  }
  if (limited(request, limitKind(path))) return json({ detail: "Too many requests. Wait a minute and try again." }, 429);
  if (!openAIKey()) return json({ detail: "The AI provider is not configured. Add OPENAI_API_KEY on the server." }, 503);
  if (path === "provider/check" && request.method === "GET") {
    const answer = await generateAnswer("What is a hash map? Reply in one short sentence.");
    return answer?.answer ? json({ ok: true, detail: "The AI provider responded successfully." }) : json({ detail: "The AI provider did not respond. Check its key, model access, and quota." }, 503);
  }
  if (!LIVE_ROUTES.includes(path) || request.method !== "POST") return json({ detail: "Method not allowed." }, 405);
  let analyzeAuth: Awaited<ReturnType<typeof getAuthenticatedUser>> = null;
  if (path === "live/analyze") {
    // Screen analysis calls the paid vision model: always a signed-in account with minutes left, limited per account.
    const auth = serverSupabase ? await getAuthenticatedUser(request) : null;
    if (!auth) return json({ detail: "Sign in is required." }, 401);
    analyzeAuth = auth;
    if (auth.user.minute_limit !== null && auth.user.minute_limit - auth.user.minutes_used <= 0) return json({ detail: "You have no live minutes left. Add minutes to use Analyze." }, 402);
    if (limited(request, "analyze", auth.authId)) return json({ detail: "Too many screen analyses. Wait a minute and try again." }, 429);
  }
  let coachAuth: Awaited<ReturnType<typeof getAuthenticatedUser>> = null;
  if (COACH_ROUTES.includes(path)) {
    coachAuth = serverSupabase ? await getAuthenticatedUser(request) : null;
    if (!coachAuth) return json({ detail: "Sign in is required." }, 401);
    if (limited(request, "coach", coachAuth.authId)) return json({ detail: "Too many requests. Wait a minute and try again." }, 429);
  }

  // Limit actual bytes as well as Content-Length before parsing untrusted JSON.
  const reader = request.body?.getReader();
  if (!reader) return json({ detail: "A JSON body is required." }, 400);
  const parts: Uint8Array[] = []; let size = 0;
  while (true) {
    const { done, value } = await reader.read(); if (done) break;
    size += value.byteLength;
    if (size > (BODY_LIMIT[path] ?? 100000)) { await reader.cancel(); return json({ detail: "Request context is too large." }, 413); }
    parts.push(value);
  }
  let body: Record<string, unknown>;
  try {
    const value: unknown = JSON.parse(Buffer.concat(parts).toString("utf8"));
    if (!value || typeof value !== "object" || Array.isArray(value)) throw new Error();
    body = value as Record<string, unknown>;
  } catch { return json({ detail: "Send a valid JSON object." }, 400); }

  if (path === "live/discussion") {
    const result = await discussionResponse(body, request.signal);
    if (result === undefined) return json({ detail: "Supply a discussion topic or transcript and a valid action." }, 400);
    return result ? json(result) : json({ detail: "Discussion suggestions are unavailable. Try again." }, 503);
  }
  if (path === "live/speech-ticket") {
    // The browser may only choose among the offered language combinations; everything else is the server's.
    const keys = Object.keys(body);
    const languages = keys.length === 0 ? ["en"] : keys.length === 1 && keys[0] === "languages" ? validSpeechLanguages(body.languages) : null;
    if (!languages) return json({ detail: "Speech configuration is managed by the server." }, 400);
    const ticket = await createSpeechTicket(request.signal, languages);
    // 503 means no microphone mode can work (like a missing key above); 502 means only the token failed.
    if (ticket === "refused") return json({ detail: SPEECH_SERVICE_UNAVAILABLE }, 503);
    return ticket ? json(ticket) : json({ detail: "Streaming recognition is unavailable. Select Enhanced microphone and restart." }, 502);
  }

  if (path === "live/analyze") {
    const images = validScreenImages(body);
    if (!images) return json({ detail: `Send one JPEG or PNG screenshot of at most about 3 MB, or up to ${MAX_SCREEN_PARTS} parts of one long question.` }, 400);
    if (body.preferences !== undefined && (!body.preferences || typeof body.preferences !== "object" || Array.isArray(body.preferences))) return json({ detail: "Preferences must be an object." }, 400);
    const context = body.interview_context === undefined ? null : sanitizeInterviewContext(body.interview_context);
    if (body.interview_context !== undefined && !context) return json({ detail: "Interview context has an unsupported format." }, 400);
    const preferences = (body.preferences || {}) as Record<string, unknown>;
    // Think mode: the second look at a bug or a hard problem, with code from the repository open in the app.
    const think = body.think === undefined || body.think === null ? null : sanitizeThink(body.think);
    if (body.think !== undefined && body.think !== null && !think) return json({ detail: "The Think request has an unsupported format." }, 400);
    const repoCode = body.repo_code === undefined ? [] : sanitizeRepoCode(body.repo_code);
    if (!repoCode) return json({ detail: "The repository code has an unsupported format." }, 400);
    // Code the user showed in earlier screenshots of this session, kept by the app (same shape as repository code).
    const seenCode = body.seen_code === undefined ? [] : sanitizeRepoCode(body.seen_code);
    if (!seenCode) return json({ detail: "The earlier screen code has an unsupported format." }, 400);
    if (body.note !== undefined && typeof body.note !== "string") return json({ detail: "The note must be text." }, 400);
    if (think && analyzeAuth && limited(request, "think", analyzeAuth.authId)) return json({ detail: "Too many Think mode answers in a minute. Wait a moment and try again." }, 429);
    // MCQ sessions have no timer: each screenshot uses one minute, charged here on the server once it is answered.
    const mcqCharge = preferences.session_type === "mcq" && analyzeAuth ? images.length : 0;
    if (mcqCharge && analyzeAuth && analyzeAuth.user.minute_limit !== null) {
      const left = analyzeAuth.user.minute_limit - analyzeAuth.user.minutes_used;
      if (left < mcqCharge) return json({ detail: `This needs ${mcqCharge} minute${mcqCharge === 1 ? "" : "s"} (one per screenshot) and you have ${Math.max(0, Math.floor(left))} left. Add minutes to keep going.` }, 402);
    }
    const started = Date.now();
    const cancellation = new AbortController(); const encoder = new TextEncoder();
    const stream = new ReadableStream<Uint8Array>({
      async start(controller) {
        const send = (event: unknown) => { if (!cancellation.signal.aborted) controller.enqueue(encoder.encode(JSON.stringify(event) + "\n")); };
        try {
          const reply = await analyzeScreen(images, preferences, context, preview => send({ type: "preview", question: preview.question, answer: preview.answer }), AbortSignal.any([request.signal, cancellation.signal]),
            { note: typeof body.note === "string" ? body.note : undefined, projectNotes: typeof body.project_notes === "string" ? body.project_notes : undefined,
              repoMap: typeof body.repo_map === "string" ? body.repo_map : undefined, repoCode, seenCode, think });
          if (!reply) send({ type: "error", detail: "Screen analysis is unavailable right now. Try again in a moment." });
          // The first look wants Think mode: the app asks again with `think` (nothing is charged for this look).
          else if (reply.think) send({ type: "think", question: reply.question, kind: reply.think.kind, search_terms: reply.think.search_terms,
            ...(reply.project_notes ? { project_notes: reply.project_notes } : {}), ...(reply.screen_code ? { screen_code: reply.screen_code } : {}) });
          else {
            // Charge only for an answer; a screen with no question costs nothing.
            let user: Record<string, unknown> | undefined;
            if (mcqCharge && reply.answer && serverSupabase && analyzeAuth) {
              await addUsageSeconds(serverSupabase, analyzeAuth.user.id, mcqCharge * MCQ_SECONDS_PER_SCREENSHOT);
              const minutesUsed = Math.round((analyzeAuth.user.minutes_used + mcqCharge) * 100) / 100;
              const limit = analyzeAuth.user.minute_limit;
              user = { ...analyzeAuth.user, minutes_used: minutesUsed, ...(limit !== null ? { credit_minutes_remaining: Math.max(0, Math.round((limit - minutesUsed) * 100) / 100) } : {}) };
            }
            send({ type: "complete", requests_answer: Boolean(reply.answer), speaker_role: "unknown", question: reply.question, answer: reply.answer, evidence: [], keywords: [], latency_ms: Date.now() - started,
              ...(reply.kind ? { kind: reply.kind } : {}), ...(reply.thought ? { thought: true } : {}), ...(reply.project_notes ? { project_notes: reply.project_notes } : {}),
              ...(reply.screen_code ? { screen_code: reply.screen_code } : {}), ...(reply.unverified ? { unverified: reply.unverified } : {}),
              ...(user ? { user, charged_minutes: mcqCharge } : {}) });
          }
        } catch { send({ type: "error", detail: "The screen analysis was interrupted. Try again." }); }
        finally { if (!cancellation.signal.aborted) controller.close(); }
      },
      cancel() { cancellation.abort(); },
    });
    return new Response(stream, { headers: { "Content-Type": "application/x-ndjson; charset=utf-8", "Cache-Control": "no-cache, no-store, no-transform", "X-Accel-Buffering": "no" } });
  }

  if (path === "live/debrief" && coachAuth) {
    const debriefRequest = sanitizeDebriefRequest(body);
    if (!debriefRequest) return json({ detail: "This session has no answered questions to debrief." }, 400);
    const debrief = await sessionDebrief(debriefRequest, request.signal);
    return debrief ? json({ debrief }) : json({ detail: "The debrief is unavailable right now. Try again in a moment." }, 503);
  }

  if (path === "live/transcribe") {
    const audio = validMicrophoneWav(body.audio);
    if (!audio) return json({ detail: "Send a microphone WAV segment of at most six seconds." }, 400);
    if (body.fast_answer === true) {
      const context = sanitizeInterviewContext(body.interview_context);
      if (!context || !body.preferences || typeof body.preferences !== "object" || Array.isArray(body.preferences) || typeof body.prefix !== "string" || body.prefix.length > 4000) return json({ detail: "Invalid audio answer context." }, 400);
      const preferences = body.preferences as Record<string, unknown>;
      const clip = { data: audio, prefix: body.prefix, overlap: body.overlap === true };
      if (body.stream === true) {
        const cancellation = new AbortController(); const encoder = new TextEncoder();
        const stream = new ReadableStream<Uint8Array>({
          async start(controller) {
            const send = (event: unknown) => { if (!cancellation.signal.aborted) controller.enqueue(encoder.encode(JSON.stringify(event) + "\n")); };
            try {
              const reply = await generateAnswer("", preferences, [], [], [], preview => {
                if (typeof preview.transcript === "string" && preview.transcript.length <= 3000) {
                  const { transcript, ...answer } = preview;
                  send({ type: "preview", text: transcript, reply: { requests_answer: true, ...answer } });
                }
              }, AbortSignal.any([request.signal, cancellation.signal]), context, clip);
              if (reply && typeof reply.transcript === "string") {
                const { transcript, ...answer } = reply;
                send({ type: "complete", text: transcript, reply: answer });
              } else send({ type: "error", detail: "Audio understanding is unavailable. Please repeat the question." });
            } catch (error) { send({ type: "error", detail: error instanceof AnswerStoppedError ? error.message : "The audio connection was interrupted. Please repeat the question." }); }
            finally { if (!cancellation.signal.aborted) controller.close(); }
          },
          cancel() { cancellation.abort(); },
        });
        return new Response(stream, { headers: { "Content-Type": "application/x-ndjson; charset=utf-8", "Cache-Control": "no-cache, no-store, no-transform", "X-Accel-Buffering": "no" } });
      }
      const reply = await generateAnswer("", preferences, [], [], [], undefined, request.signal, context, clip);
      if (!reply || typeof reply.transcript !== "string") return json({ detail: "Audio understanding is unavailable. Please repeat the question." }, 503);
      const { transcript, ...answer } = reply;
      return json({ text: transcript, reply: answer });
    }
    const text = await transcribeMicrophone(audio, request.signal);
    return text === null ? json({ detail: "Audio transcription is unavailable. Restart the session or use Standard microphone mode." }, 503) : json({ text });
  }

  if (typeof body.question !== "string" || !body.question.trim() || body.question.length > 4000) return json({ detail: "Question must contain 1–4000 characters." }, 400);
  if (body.preferences !== undefined && (!body.preferences || typeof body.preferences !== "object" || Array.isArray(body.preferences))) return json({ detail: "Preferences must be an object." }, 400);
  if (body.evidence !== undefined && !Array.isArray(body.evidence) || body.history !== undefined && !Array.isArray(body.history)) return json({ detail: "Evidence and history must be arrays." }, 400);
  const preferences = (body.preferences || {}) as Record<string, unknown>;
  const evidence = ((body.evidence || []) as unknown[]).filter((item): item is Record<string, unknown> => !!item && typeof item === "object" && !Array.isArray(item)).filter(item => typeof item.text === "string").slice(0, 5).map(item => ({
    ...item, text: String(item.text).slice(0, 4000), source_name: typeof item.source_name === "string" ? item.source_name.slice(0, 200) : "Uploaded source", verified_contribution: false,
  }));
  const history = ((body.history || []) as unknown[]).filter((item): item is Record<string, unknown> => !!item && typeof item === "object").filter(item => typeof item.question === "string" && typeof item.answer === "string").slice(-4).map(item => ({ question: String(item.question).slice(0, 4000), answer: String(item.answer).slice(0, 10000) }));
  const question = body.question.trim();
  if (body.request_focus !== undefined && (typeof body.request_focus !== "string" || body.request_focus.length > 4000)) return json({ detail: "Request focus must contain at most 4000 characters." }, 400);
  const requestFocus = typeof body.request_focus === "string" ? body.request_focus : undefined;
  const answerOptions = { alreadyAnswered: Array.isArray(body.already_answered) ? body.already_answered.filter((item): item is string => typeof item === "string").slice(-8).map(item => item.slice(0, 200)) : [] };
  const usedEvidence = (indices: number[]) => preferences.personalization === "technical" ? [] : evidence.slice(0, 3).filter((_, index) => indices.includes(index));
  const interviewContext = body.interview_context === undefined ? null : sanitizeInterviewContext(body.interview_context);
  if (body.interview_context !== undefined && !interviewContext) return json({ detail: "Interview context has an unsupported format." }, 400);
  const started = Date.now();
  const speechHistory = Array.isArray(body.speechHistory) ? body.speechHistory.filter((item): item is Record<string, unknown> => !!item && typeof item === "object").filter(item => typeof item.text === "string").slice(-8).map(item => ({ role: ["user", "interviewer"].includes(String(item.role)) ? String(item.role) : "unknown", text: String(item.text).slice(0, 4000) })) : [];
  if (body.stream === true) {
    const cancellation = new AbortController();
    const encoder = new TextEncoder();
    const stream = new ReadableStream<Uint8Array>({
      async start(controller) {
        const send = (event: unknown) => { if (!cancellation.signal.aborted) controller.enqueue(encoder.encode(JSON.stringify(event) + "\n")); };
        try {
          const reply = await generateAnswer(question, preferences, evidence, history, speechHistory, preview => send({ type: "preview", ...preview }), AbortSignal.any([request.signal, cancellation.signal]), interviewContext, undefined, requestFocus, answerOptions);
          if (reply) send({ type: "complete", ...reply, evidence: usedEvidence(reply.evidence_indices), latency_ms: Date.now() - started });
          else send({ type: "error", detail: "The AI provider is temporarily unavailable or its quota was reached. Please repeat the question." });
        } catch (error) { send({ type: "error", detail: error instanceof AnswerStoppedError ? error.message : "The answer connection was interrupted. Please repeat the question." }); }
        finally { if (!cancellation.signal.aborted) controller.close(); }
      },
      cancel() { cancellation.abort(); },
    });
    return new Response(stream, { headers: { "Content-Type": "application/x-ndjson; charset=utf-8", "Cache-Control": "no-cache, no-store, no-transform", "X-Accel-Buffering": "no" } });
  }
  const reply = await generateAnswer(question, preferences, evidence, history, speechHistory, undefined, request.signal, interviewContext, undefined, requestFocus, answerOptions);
  if (!reply) return json({ detail: "The AI provider could not answer. Check model access, quota, and connection, then try again." }, 503);
  return json({ ...reply, evidence: usedEvidence(reply.evidence_indices), keywords: question.split(/\s+/).filter(w => w.length > 2).slice(0, 5), latency_ms: Date.now() - started });
}

export { handle as GET, handle as POST, handle as PATCH, handle as DELETE };
