import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import { POST } from "../app/api/[...path]/route";

/** Mixed-language speech tickets: the browser picks an offered combination; English is the fallback. */
const fetchMock = vi.fn<typeof fetch>();
const params = { params: Promise.resolve({ path: ["live", "speech-ticket"] }) };
let ip = 0;
const request = (body: unknown) => new NextRequest("http://localhost/api/live/speech-ticket", { method: "POST", body: JSON.stringify(body), headers: { "X-InterviewPilot": "1", "x-real-ip": `mixed-speech-${++ip}` } });
const secret = (value: string) => Response.json({ value, expires_at: Math.floor(Date.now() / 1000) + 600 });
const sentLanguages = () => fetchMock.mock.calls.map(([, options]) => JSON.parse(String(options?.body)).session.audio.input.transcription.languages);

beforeEach(() => { vi.stubEnv("NEXT_PUBLIC_WORKSPACE_MODE", "browser"); vi.stubEnv("OPENAI_API_KEY", "server-key"); vi.stubGlobal("fetch", fetchMock); fetchMock.mockReset(); });
afterEach(() => { vi.unstubAllEnvs(); vi.unstubAllGlobals(); });

describe("mixed-language speech tickets", () => {
  it("locks the secret to the chosen languages and says which ones it used", async () => {
    fetchMock.mockImplementation(async () => secret("ek_mixed"));
    const response = await POST(request({ languages: ["en", "hi"] }), params);
    expect(response.status).toBe(200);
    expect(await response.json()).toMatchObject({ token: "ek_mixed", languages: ["en", "hi"] });
    expect(sentLanguages()).toEqual([["en", "hi"]]);
  });

  it("falls back to English when the provider refuses the mix", async () => {
    fetchMock.mockImplementationOnce(async () => new Response("unsupported language", { status: 400 })).mockImplementation(async () => secret("ek_english"));
    const ticket = await (await POST(request({ languages: ["en", "te"] }), params)).json();
    expect(ticket).toMatchObject({ token: "ek_english", languages: ["en"] });
    expect(sentLanguages()).toEqual([["en", "te"], ["en"]]);
  });

  it.each([{ languages: ["fr"] }, { languages: ["en", "hi"], model: "x" }, { languages: "en-hi" }])("rejects anything else", async body => {
    expect((await POST(request(body), params)).status).toBe(400);
    expect(fetchMock).not.toHaveBeenCalled();
  });
});
