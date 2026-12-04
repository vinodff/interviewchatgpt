import { describe, expect, it } from "vitest";
import { speechCloseMessage, SPEECH_SERVICE_UNAVAILABLE, STREAM_INTERRUPTED } from "@/lib/streaming-speech-config";

describe("speechCloseMessage", () => {
  it("blames the service, not the user, when the provider refuses the account", () => {
    expect(speechCloseMessage("Your prepayment credits are depleted. Please go to AI Studio at https://ai.studio/projects")).toBe(SPEECH_SERVICE_UNAVAILABLE);
    expect(speechCloseMessage("RESOURCE_EXHAUSTED: quota exceeded")).toBe(SPEECH_SERVICE_UNAVAILABLE);
    expect(speechCloseMessage("Billing account disabled")).toBe(SPEECH_SERVICE_UNAVAILABLE);
    expect(speechCloseMessage("You exceeded your current quota, please check your plan and billing details.")).toBe(SPEECH_SERVICE_UNAVAILABLE);
    expect(speechCloseMessage("Incorrect API key provided: ek_abc.")).toBe(SPEECH_SERVICE_UNAVAILABLE);
  });

  it("keeps the restart advice for an ordinary dropped connection", () => {
    expect(speechCloseMessage("")).toBe(STREAM_INTERRUPTED);
    expect(speechCloseMessage(undefined)).toBe(STREAM_INTERRUPTED);
    expect(speechCloseMessage("Internal error encountered.")).toBe(STREAM_INTERRUPTED);
  });
});
