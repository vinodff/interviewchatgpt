import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import { GET, POST } from "../app/api/[...path]/route";
const fetchMock = vi.fn<typeof fetch>();
const params = { params: Promise.resolve({ path: ["live", "speech-ticket"] }) };
let ip = 0;
const request = (body: unknown = {}, headers = {}) => new NextRequest("http://localhost/api/live/speech-ticket", { method: "POST", body: JSON.stringify(body), headers: { "X-InterviewPilot": "1", "x-real-ip": `speech-test-${++ip}`, ...headers } });
beforeEach(() => { vi.stubEnv("NEXT_PUBLIC_WORKSPACE_MODE", "browser"); vi.stubEnv("GEMINI_API_KEY", "server-only-secret"); vi.stubGlobal("fetch", fetchMock); fetchMock.mockReset(); });
afterEach(() => { vi.unstubAllEnvs(); vi.unstubAllGlobals(); });
const tokenCalls = () => fetchMock.mock.calls.filter(([url]) => String(url).endsWith("/auth_tokens"));
/** The token endpoint answers with `token()`; the account check answers with `account()` (a paying account by default). */
function provider(token: () => Response | Promise<Response>, account: () => Response | Promise<Response> = () => Response.json({ candidates: [] })) {
  fetchMock.mockImplementation(async url => String(url).endsWith("/auth_tokens") ? token() : account());
}
describe("constrained streaming speech tickets", () => {
  it("returns only a one-session ephemeral credential with all setup parameters locked", async () => {
    provider(() => Response.json({ name: "auth_tokens/short-lived", private: "not returned" }));
    const response = await POST(request(), params); const ticket = await response.json();
    expect(response.status).toBe(200); expect(response.headers.get("Cache-Control")).toContain("no-store");
    expect(Object.keys(ticket).sort()).toEqual(["expires_at", "token"]); expect(JSON.stringify(ticket)).not.toContain("server-only-secret");
    for (const [url] of fetchMock.mock.calls) expect(String(url)).not.toContain("server-only-secret");
    const [, options] = tokenCalls()[0];
    const wire = JSON.parse(String(options?.body)); expect(wire.uses).toBe(1); expect(wire.fieldMask).toBeUndefined();
    expect(wire.bidiGenerateContentSetup).toMatchObject({ model: "models/gemini-3.5-transcribe-live", generationConfig: { responseModalities: ["TEXT"] }, inputAudioTranscription: { languageCodes: ["en-IN", "en-US"], mode: "VERBATIM" } });
    expect(new Date(wire.newSessionExpireTime).getTime() - Date.now()).toBeLessThanOrEqual(60000);
  });
  it.each([{ model: "arbitrary" }, { uses: 100 }, { tools: [] }])("rejects client configuration overrides", async body => { expect((await POST(request(body), params)).status).toBe(400); expect(fetchMock).not.toHaveBeenCalled(); });
  it("blocks cross-origin requests and unsupported methods", async () => {
    expect((await POST(request({}, { Origin: "https://evil.test" }), params)).status).toBe(403);
    expect((await GET(new NextRequest("http://localhost/api/live/speech-ticket", { headers: { "X-InterviewPilot": "1", "x-real-ip": `speech-get-${++ip}` } }), params)).status).toBe(405);
    expect(fetchMock).not.toHaveBeenCalled();
  });
  it("caps token issuance separately from answer requests", async () => {
    provider(() => Response.json({ name: "auth_tokens/limited" }));
    const headers = { "x-real-ip": `limit-speech-${++ip}` };
    for (let i = 0; i < 4; i++) expect((await POST(request({}, headers), params)).status).toBe(200);
    expect((await POST(request({}, headers), params)).status).toBe(429); expect(tokenCalls()).toHaveLength(4);
  });
  it.each([new Response("private provider details", { status: 429 }), Response.json({ name: "long-lived-key" }), Response.json({ name: 1 })])("never exposes provider error bodies or invalid credentials", async upstream => {
    provider(() => upstream); const response = await POST(request(), params);
    // 502: only the token failed, so Enhanced microphone can still work.
    expect(response.status).toBe(502); expect(await response.text()).not.toMatch(/private provider|long-lived-key|server-only-secret/);
  });
  it("reports a refused provider account as a 503 outage without waiting for the token", async () => {
    let tokenAborted = false;
    provider(() => new Promise<Response>((_, reject) => {
      const signal = fetchMock.mock.calls.find(([url]) => String(url).endsWith("/auth_tokens"))?.[1]?.signal;
      signal?.addEventListener("abort", () => { tokenAborted = true; reject(signal.reason); });
    }), () => new Response(JSON.stringify({ error: { code: 402, message: "Your prepayment credits are depleted. private provider details" } }), { status: 402 }));
    const response = await POST(request(), params);
    expect(response.status).toBe(503); expect(await response.text()).not.toMatch(/prepayment|private provider|server-only-secret/);
    expect(tokenAborted).toBe(true);
  });
  it("issues the ticket without waiting for a slow account check", async () => {
    provider(() => Response.json({ name: "auth_tokens/fast" }), () => new Promise<Response>(() => undefined));
    const response = await POST(request(), params);
    expect(response.status).toBe(200); expect((await response.json()).token).toBe("auth_tokens/fast");
  });
  it("retries a token request the busy provider dropped, so the session still starts", async () => {
    let calls = 0;
    provider(() => ++calls === 1 ? new Response("busy", { status: 503 }) : Response.json({ name: "auth_tokens/second-try" }));
    const response = await POST(request(), params);
    expect(response.status).toBe(200); expect((await response.json()).token).toBe("auth_tokens/second-try"); expect(tokenCalls()).toHaveLength(2);
  });
  it("does not retry a token request the provider rejected for good", async () => {
    provider(() => new Response("bad request", { status: 400 }));
    expect((await POST(request(), params)).status).toBe(502); expect(tokenCalls()).toHaveLength(1);
  });
  it("ignores account-check failures that are not a refusal", async () => {
    provider(() => Response.json({ name: "auth_tokens/ok" }), () => new Response("model not found", { status: 404 }));
    expect((await POST(request(), params)).status).toBe(200);
  });
});
