import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import { GET, POST } from "../app/api/[...path]/route";
import { openAIError } from "./fixtures/openai";
const fetchMock = vi.fn<typeof fetch>();
const params = { params: Promise.resolve({ path: ["live", "speech-ticket"] }) };
let ip = 0;
const request = (body: unknown = {}, headers = {}) => new NextRequest("http://localhost/api/live/speech-ticket", { method: "POST", body: JSON.stringify(body), headers: { "X-InterviewPilot": "1", "x-real-ip": `speech-test-${++ip}`, ...headers } });
beforeEach(() => { vi.stubEnv("NEXT_PUBLIC_WORKSPACE_MODE", "browser"); vi.stubEnv("OPENAI_API_KEY", "server-only-secret"); vi.stubGlobal("fetch", fetchMock); fetchMock.mockReset(); });
afterEach(() => { vi.unstubAllEnvs(); vi.unstubAllGlobals(); });
const secretCalls = () => fetchMock.mock.calls.filter(([url]) => String(url) === "https://api.openai.com/v1/realtime/client_secrets");
const inTenMinutes = () => Math.floor(Date.now() / 1000) + 600;
const secret = (value = "ek_short-lived", extra: Record<string, unknown> = {}) => Response.json({ value, expires_at: inTenMinutes(), session: { type: "transcription" }, ...extra });
describe("short-lived streaming speech tickets", () => {
  it("returns only a short-lived client secret locked to the transcription session", async () => {
    fetchMock.mockImplementation(async () => secret("ek_short-lived", { private: "not returned" }));
    const response = await POST(request(), params); const ticket = await response.json();
    expect(response.status).toBe(200); expect(response.headers.get("Cache-Control")).toContain("no-store");
    expect(Object.keys(ticket).sort()).toEqual(["expires_at", "token"]); expect(ticket.token).toBe("ek_short-lived");
    expect(ticket.expires_at).toBeGreaterThan(Date.now()); expect(JSON.stringify(ticket)).not.toContain("server-only-secret");
    const [url, options] = secretCalls()[0];
    expect(String(url)).not.toContain("server-only-secret"); expect(new Headers(options?.headers).get("authorization")).toBe("Bearer server-only-secret");
    const wire = JSON.parse(String(options?.body));
    expect(wire.expires_after).toEqual({ anchor: "created_at", seconds: 600 });
    expect(wire.session).toMatchObject({ type: "transcription", audio: { input: { format: { type: "audio/pcm", rate: 24000 }, transcription: { model: "gpt-live-transcribe", languages: ["en"] }, turn_detection: null } } });
    expect(wire.session.audio.input.transcription.keywords).toContain("DBMS");
  });
  it.each([{ model: "arbitrary" }, { session: {} }, { expires_after: { seconds: 7200 } }])("rejects client configuration overrides", async body => { expect((await POST(request(body), params)).status).toBe(400); expect(fetchMock).not.toHaveBeenCalled(); });
  it("blocks cross-origin requests and unsupported methods", async () => {
    expect((await POST(request({}, { Origin: "https://evil.test" }), params)).status).toBe(403);
    expect((await GET(new NextRequest("http://localhost/api/live/speech-ticket", { headers: { "X-InterviewPilot": "1", "x-real-ip": `speech-get-${++ip}` } }), params)).status).toBe(405);
    expect(fetchMock).not.toHaveBeenCalled();
  });
  it("caps ticket issuance separately from answer requests", async () => {
    fetchMock.mockImplementation(async () => secret("ek_limited"));
    const headers = { "x-real-ip": `limit-speech-${++ip}` };
    for (let i = 0; i < 4; i++) expect((await POST(request({}, headers), params)).status).toBe(200);
    expect((await POST(request({}, headers), params)).status).toBe(429); expect(secretCalls()).toHaveLength(4);
  });
  it.each([
    () => new Response("private provider details", { status: 400 }),
    () => Response.json({ value: "sk-long-lived-key", expires_at: inTenMinutes() }),
    () => Response.json({ value: 1, expires_at: inTenMinutes() }),
    () => Response.json({ value: "ek_expired", expires_at: Math.floor(Date.now() / 1000) - 1 }),
  ])("never exposes provider error bodies or invalid credentials", async upstream => {
    fetchMock.mockImplementation(async () => upstream()); const response = await POST(request(), params);
    // 502: only the ticket failed, so Enhanced microphone can still work.
    expect(response.status).toBe(502); expect(await response.text()).not.toMatch(/private provider|long-lived-key|server-only-secret|ek_expired/);
  });
  it.each([
    ["an invalid key", () => openAIError(401, "invalid_api_key")],
    ["an exhausted quota", () => openAIError(429, "insufficient_quota")],
  ])("reports %s as a 503 outage, since no microphone mode can work", async (_reason, upstream) => {
    fetchMock.mockImplementation(async () => upstream());
    const response = await POST(request(), params);
    expect(response.status).toBe(503); expect(await response.text()).not.toMatch(/upstream detail|server-only-secret/); expect(secretCalls()).toHaveLength(1);
  });
  it("retries a ticket request the busy provider dropped, so the session still starts", async () => {
    let calls = 0;
    fetchMock.mockImplementation(async () => ++calls === 1 ? new Response("busy", { status: 503 }) : secret("ek_second-try"));
    const response = await POST(request(), params);
    expect(response.status).toBe(200); expect((await response.json()).token).toBe("ek_second-try"); expect(secretCalls()).toHaveLength(2);
  });
  it("retries once after a rate limit, then gives up", async () => {
    fetchMock.mockImplementation(async () => openAIError(429, "rate_limit_exceeded"));
    expect((await POST(request(), params)).status).toBe(502); expect(secretCalls()).toHaveLength(2);
  });
  it("does not retry a ticket request the provider rejected for good", async () => {
    fetchMock.mockImplementation(async () => new Response("bad request", { status: 400 }));
    expect((await POST(request(), params)).status).toBe(502); expect(secretCalls()).toHaveLength(1);
  });
  it("explains a missing server key without contacting the provider", async () => {
    vi.stubEnv("OPENAI_API_KEY", "");
    const response = await POST(request(), params);
    expect(response.status).toBe(503); expect(await response.text()).toContain("OPENAI_API_KEY"); expect(fetchMock).not.toHaveBeenCalled();
  });
});
