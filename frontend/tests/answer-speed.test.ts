import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { isIncompleteSpeech, isCandidateQuestion } from "@/lib/speech-request";
import { speechTiming } from "@/lib/speech-timing";

const api = vi.hoisted(() => ({ api: vi.fn(), token: null as string | null }));
vi.mock("../lib/api", async importOriginal => ({ ...await importOriginal<typeof import("../lib/api")>(), api: api.api, getApiAuthToken: () => api.token }));
import { forgetKnowledge, loadKnowledgeChunks } from "@/lib/knowledge-cache";

/** Resume questions must go out as fast as technical ones: same short wait once the speaker stops. */
describe("questions about the candidate are sent as quickly as technical ones", () => {
  it.each([
    "Tell me about yourself", "Introduce yourself", "Walk me through your resume", "What projects have you worked on",
    "Which tools are you comfortable with", "Which certifications do you have", "What is your CGPA", "Have you used Docker",
    "Do you have any questions for us", "Explain your final year project",
  ])("%s", question => {
    expect(speechTiming({ text: question, final: true, hasContext: false })).toMatchObject({ delay_ms: 350, kind: "request" });
    expect(speechTiming({ text: question, final: true, hasContext: false }).delay_ms).toBe(speechTiming({ text: "What is a deadlock", final: true, hasContext: false }).delay_ms);
  });

  it.each(["Which data structure would you", "Walk me through your", "Tell me about", "What is the difference between", "So I was looking at your profile and"])("still waits for the rest of %s", text => {
    expect(speechTiming({ text, final: true, hasContext: false }).kind).not.toBe("request");
  });

  it("treats a question ending in its verb's preposition as finished", () => {
    expect(isIncompleteSpeech("What projects have you worked on")).toBe(false);
    expect(isIncompleteSpeech("Which frameworks are you familiar with")).toBe(false);
    expect(isIncompleteSpeech("Tell me about")).toBe(true);
    expect(isIncompleteSpeech("What is the difference between")).toBe(true);
    expect(isCandidateQuestion("I see you worked at Acme")).toBe(false);
  });
});

describe("the session's sources load once and are reused", () => {
  beforeEach(() => { forgetKnowledge(); api.api.mockReset(); api.token = "token-a"; });
  afterEach(() => { forgetKnowledge(); });
  const chunk = (source_id: string) => ({ id: `${source_id}-1`, source_id, source_name: "Resume.pdf", text: "Built BizPilot AI with React.", locator: "Section 1" });

  it("loads the chosen sources once, so the session started after setup needs no network wait", async () => {
    api.api.mockResolvedValue([chunk("r1"), chunk("other")]);
    expect(await loadKnowledgeChunks(["r1"], 1000)).toEqual([chunk("r1")]);
    expect(await loadKnowledgeChunks(["r1"], 2000)).toEqual([chunk("r1")]);
    expect(api.api).toHaveBeenCalledTimes(1);
    expect(api.api).toHaveBeenCalledWith("/knowledge/chunks?sources=r1");
  });

  it("never asks for an empty selection, and loads again after an upload, sign-out or another account", async () => {
    api.api.mockResolvedValue([chunk("r1")]);
    expect(await loadKnowledgeChunks([])).toEqual([]);
    expect(api.api).not.toHaveBeenCalled();
    await loadKnowledgeChunks(["r1"], 1000);
    api.token = "token-b"; await loadKnowledgeChunks(["r1"], 1000);
    forgetKnowledge(); await loadKnowledgeChunks(["r1"], 1000);
    expect(api.api).toHaveBeenCalledTimes(3);
  });

  it("refreshes all sources after a minute and chosen ones after ten, and does not keep a failed load", async () => {
    api.api.mockResolvedValue([chunk("r1")]);
    await loadKnowledgeChunks(null, 0); await loadKnowledgeChunks(null, 61_000);
    await loadKnowledgeChunks(["r1"], 0); await loadKnowledgeChunks(["r1"], 9 * 60_000);
    expect(api.api).toHaveBeenCalledTimes(3);
    api.api.mockRejectedValueOnce(new Error("offline"));
    await expect(loadKnowledgeChunks(["r2"], 0)).rejects.toThrow("offline");
    await loadKnowledgeChunks(["r2"], 1);
    expect(api.api).toHaveBeenCalledTimes(5);
  });
});
