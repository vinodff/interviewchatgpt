import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
const mocks = vi.hoisted(() => ({ api: vi.fn(), packet: null as null | ((value: ArrayBuffer) => void), stop: vi.fn(), capture: vi.fn(), captureReady: null as null | Promise<void> }));
vi.mock("../lib/api", async original => ({ ...await original<typeof import("../lib/api")>(), api: mocks.api }));
vi.mock("../lib/capture", () => ({ AudioCapture: class {
  ready = mocks.captureReady || Promise.resolve();
  constructor(...args: unknown[]) { mocks.capture(...args); mocks.packet = args[1] as typeof mocks.packet; }
  stop = mocks.stop;
} }));
import { StreamingRecognition, toProviderPcm } from "../lib/streaming-recognition";
import { ApiError } from "../lib/api";
import { realtimeProvider } from "./fixtures/openai";
class Socket {
  static OPEN = 1; static instances: Socket[] = [];
  readyState = 1; bufferedAmount = 0; binaryType = "";
  onopen: (() => void) | null = null; onclose: ((event?: { code: number; reason: string }) => void) | null = null; onerror: (() => void) | null = null;
  onmessage: ((event: { data: unknown }) => void) | null = null;
  send = vi.fn(); close = vi.fn();
  constructor(public url: string, public protocols?: string[]) { Socket.instances.push(this); }
  message(value: unknown) { this.onmessage?.({ data: JSON.stringify(value) }); }
  /** The events this socket sent, parsed. */
  sent(): Array<{ type: string; audio?: string }> { return this.send.mock.calls.map(call => JSON.parse(call[0])); }
  count(type: string) { return this.sent().filter(event => event.type === type).length; }
}
const frame = (amplitude: number) => { const buffer = new ArrayBuffer(3201); const view = new DataView(buffer); for (let i = 0; i < 1600; i++) view.setInt16(i * 2 + 1, Math.round(amplitude * Math.sin(i / 6)), true); return buffer; };
const TOKEN = "ek_temporary-test";
beforeEach(() => { vi.useFakeTimers(); vi.clearAllMocks(); Socket.instances = []; mocks.captureReady = null; vi.stubGlobal("WebSocket", Socket); mocks.api.mockImplementation(async () => ({ token: TOKEN, expires_at: Date.now() + 10 * 60000 })); });
afterEach(() => { vi.unstubAllGlobals(); vi.useRealTimers(); });
async function connected() {
  const recognition = new StreamingRecognition(vi.fn(), vi.fn()); recognition.onerror = vi.fn(); recognition.onresult = vi.fn(); recognition.onend = vi.fn(); recognition.start();
  await vi.advanceTimersByTimeAsync(0); const socket = Socket.instances.at(-1)!; socket.onopen?.();
  const provider = realtimeProvider(value => socket.message(value)); provider.ready(); await recognition.ready;
  return { recognition, socket, provider };
}
const results = (recognition: StreamingRecognition) => vi.mocked(recognition.onresult!).mock.calls.map(([event]) => [event.results[0][0].transcript, event.results[0].isFinal]);

describe("audio sent to the realtime transcription service", () => {
  it("turns each 16 kHz frame into 24 kHz PCM, interpolating between samples", () => {
    const pcm = toProviderPcm(Int16Array.from([0, 300, 600, 900]), 1);
    const samples = Array.from({ length: pcm.length / 2 }, (_, index) => new DataView(pcm.buffer).getInt16(index * 2, true));
    expect(samples).toEqual([0, 200, 400, 600, 800, 900]);
    expect(toProviderPcm(new Int16Array(1600), 1)).toHaveLength(4800);
  });
  it("applies gain without wrapping past the 16-bit range", () => {
    const pcm = toProviderPcm(Int16Array.from([30000, -30000]), 4);
    const view = new DataView(pcm.buffer);
    expect([view.getInt16(0, true), view.getInt16(4, true)]).toEqual([32767, -32768]);
  });
});

describe("continuous streaming recognition", () => {
  it("starts capture in the gesture, buffers initial phonemes and sends boosted 24 kHz PCM once the session is ready", async () => {
    const recognition = new StreamingRecognition(vi.fn(), vi.fn()); recognition.start(); expect(mocks.capture).toHaveBeenCalledOnce();
    mocks.packet?.(frame(30)); await vi.advanceTimersByTimeAsync(0); const socket = Socket.instances[0];
    expect(socket.url).toBe("wss://api.openai.com/v1/realtime?intent=transcription");
    expect(socket.protocols).toEqual(["realtime", `openai-insecure-api-key.${TOKEN}`]);
    socket.onopen?.(); expect(socket.send).not.toHaveBeenCalled();
    socket.message({ type: "session.created" }); await recognition.ready;
    const [append] = socket.sent(); expect(append.type).toBe("input_audio_buffer.append");
    const pcm = Buffer.from(append.audio!, "base64"); expect(pcm.length).toBe(4800); expect(Math.abs(pcm.readInt16LE(30))).toBeGreaterThan(100);
    recognition.stop(); expect(mocks.stop).toHaveBeenCalledOnce(); expect(socket.close).toHaveBeenCalledOnce();
  });
  it("shows growing interim text, delivers the final once and reuses capture at turn boundaries", async () => {
    const { recognition, provider } = await connected();
    provider.interim("What is a"); provider.interim("What is a linked list"); provider.final("What is a linked list?");
    expect(results(recognition)).toEqual([["What is a", false], ["What is a linked list", false], ["What is a linked list?", true]]);
    expect(recognition.onend).toHaveBeenCalledOnce(); recognition.start(); expect(mocks.capture).toHaveBeenCalledOnce(); recognition.stop();
  });
  it("commits the turn at a pause without stopping capture and keeps silence silent", async () => {
    const { recognition, socket } = await connected(); mocks.packet?.(frame(30)); for (let i = 0; i < 8; i++) mocks.packet?.(frame(0));
    expect(socket.count("input_audio_buffer.commit")).toBe(1);
    const silent = Buffer.from(socket.sent().filter(event => event.audio).at(-1)!.audio!, "base64"); expect(silent.every(value => value === 0)).toBe(true);
    expect(mocks.stop).not.toHaveBeenCalled(); recognition.stop();
  });
  it("cancels token provisioning and ignores its late result on Stop", async () => {
    let resolve!: (value: unknown) => void; mocks.api.mockImplementation(() => new Promise(done => { resolve = done; }));
    const recognition = new StreamingRecognition(vi.fn(), vi.fn()); recognition.start(); await vi.advanceTimersByTimeAsync(0);
    const signal = mocks.api.mock.calls[0][1].signal; recognition.stop(); expect(signal.aborted).toBe(true);
    resolve({ token: "ek_late", expires_at: Date.now() + 10000 }); await vi.advanceTimersByTimeAsync(0); expect(Socket.instances).toHaveLength(0);
  });
  it.each(["auth_tokens/old-provider", "ek_with spaces", "sk-long-lived-key"])("refuses a ticket that is not a short-lived client secret: %s", async token => {
    mocks.api.mockResolvedValue({ token, expires_at: Date.now() + 60000 });
    const recognition = new StreamingRecognition(vi.fn(), vi.fn()); recognition.onerror = vi.fn(); recognition.start(); await vi.advanceTimersByTimeAsync(0);
    expect(Socket.instances).toHaveLength(0); expect(recognition.onerror).toHaveBeenCalledWith(expect.objectContaining({ detail: expect.stringContaining("Streaming recognition is unavailable") }));
  });
  it.each([
    "broken",
    JSON.stringify(["not an event"]),
    JSON.stringify({ type: "conversation.item.input_audio_transcription.delta", item_id: "item_1", delta: 42 }),
    JSON.stringify({ type: "conversation.item.input_audio_transcription.completed", item_id: "item_1", transcript: { private: "upstream" } }),
  ])("stops with a safe explicit error for invalid messages", async raw => {
    const { recognition, socket } = await connected(); socket.onmessage?.({ data: raw });
    expect(recognition.onerror).toHaveBeenCalledWith({ error: "audio-capture", detail: expect.stringContaining("invalid response") }); expect(mocks.stop).toHaveBeenCalledOnce();
    expect(JSON.stringify(vi.mocked(recognition.onerror!).mock.calls)).not.toContain("upstream");
  });
  it("reports a provider error without its private details", async () => {
    const { recognition, socket } = await connected();
    socket.message({ type: "error", error: { type: "server_error", code: "server_error", message: "private upstream details" } });
    expect(recognition.onerror).toHaveBeenCalledWith(expect.objectContaining({ detail: expect.stringContaining("repeat the last question") }));
    expect(JSON.stringify(vi.mocked(recognition.onerror!).mock.calls)).not.toContain("private upstream");
  });
  it("says the service is down, not the microphone, when the provider reports an exhausted quota", async () => {
    const { recognition, socket } = await connected();
    socket.message({ type: "error", error: { type: "insufficient_quota", code: "insufficient_quota", message: "You exceeded your current quota, please check your plan and billing details." } });
    expect(recognition.onerror).toHaveBeenCalledWith(expect.objectContaining({ detail: expect.stringContaining("problem on our side") }));
  });
  it("ignores a commit the provider found empty, since that turn was already sent", async () => {
    const { recognition, socket } = await connected();
    socket.message({ type: "error", error: { type: "invalid_request_error", code: "input_audio_buffer_commit_empty", message: "buffer too small" } });
    expect(recognition.onerror).not.toHaveBeenCalled(); recognition.stop();
  });
  it("bounds pending audio, handshake time and transport backpressure", async () => {
    const { recognition, socket } = await connected(); socket.bufferedAmount = 64001; mocks.packet?.(frame(30)); expect(recognition.onerror).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(6020); expect(recognition.onerror).toHaveBeenCalled();
    const pending = new StreamingRecognition(vi.fn(), vi.fn()); pending.onerror = vi.fn(); pending.start(); await vi.advanceTimersByTimeAsync(0); await vi.advanceTimersByTimeAsync(8000); expect(pending.onerror).toHaveBeenCalled();
    const full = await connected(); full.socket.bufferedAmount = 64001; for (let i = 0; i < 61; i++) mocks.packet?.(frame(30)); expect(full.recognition.onerror).toHaveBeenCalled();
  });
  it("survives a slow first connection by keeping only recent startup audio", async () => {
    const recognition = new StreamingRecognition(vi.fn(), vi.fn()); recognition.onerror = vi.fn(); recognition.start();
    // Seven seconds of audio before the session is ready: more than the buffer holds and older than the stall limit.
    for (let i = 0; i < 70; i++) { mocks.packet?.(frame(30)); await vi.advanceTimersByTimeAsync(100); }
    const socket = Socket.instances.at(-1)!; socket.onopen?.(); socket.message({ type: "session.created" }); await recognition.ready;
    await vi.advanceTimersByTimeAsync(200);
    expect(recognition.onerror).not.toHaveBeenCalled();
    expect(socket.count("input_audio_buffer.append")).toBeGreaterThan(40); expect(socket.count("input_audio_buffer.append")).toBeLessThanOrEqual(50); recognition.stop();
  });
  it("commits right after the last word above steady room noise, so the final transcript comes at once", async () => {
    const { recognition, socket } = await connected();
    // Fan or street noise well above the fixed silence level, then a question, then the same noise.
    for (let i = 0; i < 20; i++) mocks.packet?.(frame(60 + (i % 3) * 5));
    for (let i = 0; i < 10; i++) mocks.packet?.(frame(3000));
    for (let i = 0; i < 6; i++) mocks.packet?.(frame(60 + (i % 3) * 5));
    const sent = socket.sent();
    const commits = sent.flatMap((value, index) => value.type === "input_audio_buffer.commit" ? [index] : []);
    // One commit for the noise that started before the room was measured, one right after the question's last word.
    expect(commits.at(-1)).toBe(sent.length - 3); recognition.stop();
  });
  it("keeps quiet speech in a noisy room as speech instead of splitting the question", async () => {
    const { recognition, socket } = await connected();
    for (let i = 0; i < 20; i++) mocks.packet?.(frame(60));
    const before = socket.count("input_audio_buffer.commit");
    // Speech only about 2.5 times the noise floor, with softer syllables between louder ones.
    for (let i = 0; i < 30; i++) mocks.packet?.(frame(i % 2 ? 150 : 130));
    expect(socket.count("input_audio_buffer.commit")).toBe(before); recognition.stop();
  });
  it("commits speech the provider heard below the local speech level once it goes quiet", async () => {
    const { recognition, socket, provider } = await connected();
    for (let i = 0; i < 5; i++) mocks.packet?.(frame(0));
    provider.interim("What is SQL");
    for (let i = 0; i < 14; i++) { mocks.packet?.(frame(0)); await vi.advanceTimersByTimeAsync(100); }
    expect(socket.count("input_audio_buffer.commit")).toBe(0);
    mocks.packet?.(frame(0)); await vi.advanceTimersByTimeAsync(100); mocks.packet?.(frame(0));
    expect(socket.count("input_audio_buffer.commit")).toBe(1); recognition.stop();
  });
  it("does not commit again for late words of a turn that was already committed", async () => {
    const { recognition, socket, provider } = await connected();
    mocks.packet?.(frame(30)); for (let i = 0; i < 4; i++) mocks.packet?.(frame(0));
    expect(socket.count("input_audio_buffer.commit")).toBe(1);
    // The provider finishes the words of the committed audio after the commit was sent.
    provider.interim("What is a"); socket.message({ type: "input_audio_buffer.committed", item_id: "item_1" });
    for (let i = 0; i < 30; i++) { mocks.packet?.(frame(0)); await vi.advanceTimersByTimeAsync(100); }
    expect(socket.count("input_audio_buffer.commit")).toBe(1); recognition.stop();
  });
  it("drops long silence instead of committing it", async () => {
    const { recognition, socket } = await connected();
    for (let i = 0; i < 100; i++) mocks.packet?.(frame(0));
    expect(socket.count("input_audio_buffer.clear")).toBe(1); expect(socket.count("input_audio_buffer.commit")).toBe(0); recognition.stop();
  });
  it("keeps the words already heard when the provider cannot finish a turn", async () => {
    const { recognition, socket } = await connected();
    socket.message({ type: "conversation.item.input_audio_transcription.delta", item_id: "item_9", delta: "Explain closures" });
    socket.message({ type: "conversation.item.input_audio_transcription.failed", item_id: "item_9", error: { message: "private" } });
    socket.message({ type: "conversation.item.input_audio_transcription.delta", item_id: "item_10", delta: "And hoisting" });
    socket.message({ type: "conversation.item.input_audio_transcription.completed", item_id: "item_10", transcript: "" });
    expect(results(recognition)).toEqual([["Explain closures", false], ["Explain closures", true], ["And hoisting", false], ["And hoisting", true]]);
    expect(recognition.onerror).not.toHaveBeenCalled(); recognition.stop();
  });
  it("does not replay unacknowledged words on a broken connection", async () => {
    const { recognition, socket } = await connected(); mocks.packet?.(frame(30)); socket.onclose?.();
    expect(recognition.onerror).toHaveBeenCalledWith(expect.objectContaining({ detail: expect.stringContaining("repeat the last question") })); expect(mocks.stop).toHaveBeenCalledOnce();
  });
  it("says the service is down, not the microphone, when the provider closes for an account problem", async () => {
    const { recognition, socket } = await connected();
    socket.onclose?.({ code: 1008, reason: "You exceeded your current quota, please check your plan and billing details." });
    expect(recognition.onerror).toHaveBeenCalledWith(expect.objectContaining({ detail: expect.stringContaining("problem on our side") }));
    expect(recognition.onerror).not.toHaveBeenCalledWith(expect.objectContaining({ detail: expect.stringContaining("Enhanced microphone") }));
  });
  it.each([
    [503, "problem on our side"], // the server or its provider account cannot serve anyone; no microphone mode helps
    [502, "Select Enhanced microphone"], // only the streaming token failed
  ])("explains a %i speech-ticket failure", async (status, detail) => {
    mocks.api.mockRejectedValue(new ApiError("ignored", status));
    const recognition = new StreamingRecognition(vi.fn(), vi.fn()); recognition.onerror = vi.fn(); recognition.start(); await vi.advanceTimersByTimeAsync(0);
    expect(recognition.onerror).toHaveBeenCalledWith(expect.objectContaining({ detail: expect.stringContaining(detail) })); expect(Socket.instances).toHaveLength(0);
  });
  it("drains a startup backlog without overtaking packets or overflowing the socket", async () => {
    const recognition = new StreamingRecognition(vi.fn(), vi.fn()); recognition.onerror = vi.fn(); recognition.start();
    // Speech-like levels: louder syllables with short quiet gaps, so no pause is detected in the backlog.
    for (let i = 0; i < 25; i++) mocks.packet?.(frame(i % 5 ? 60 + i : 10));
    await vi.advanceTimersByTimeAsync(0); const socket = Socket.instances.at(-1)!; socket.onopen?.(); socket.message({ type: "session.created" }); await recognition.ready;
    // The first batch of 10 backlog frames goes out at once; the rest follow on the next ticks.
    expect(socket.send).toHaveBeenCalledTimes(10); mocks.packet?.(frame(100));
    await vi.advanceTimersByTimeAsync(520); expect(socket.send).toHaveBeenCalledTimes(26); expect(recognition.onerror).not.toHaveBeenCalled(); recognition.stop();
  });
  it("renews at a quiet boundary without releasing hardware or replaying old audio", async () => {
    const { recognition, socket } = await connected(); await vi.advanceTimersByTimeAsync(20 * 60000);
    expect(socket.close).toHaveBeenCalledOnce(); expect(Socket.instances).toHaveLength(2); expect(mocks.capture).toHaveBeenCalledOnce();
    mocks.packet?.(frame(30)); const next = Socket.instances[1]; next.onopen?.(); next.message({ type: "session.created" }); expect(next.send).toHaveBeenCalledOnce(); recognition.stop();
  });
  it("does not renew across unfinished audio and stops before the provider's session limit", async () => {
    const { recognition } = await connected(); mocks.packet?.(frame(30)); for (let i = 0; i < 3; i++) mocks.packet?.(frame(0));
    await vi.advanceTimersByTimeAsync(20 * 60000); expect(Socket.instances).toHaveLength(1);
    await vi.advanceTimersByTimeAsync(35 * 60000); expect(recognition.onerror).toHaveBeenCalledWith(expect.objectContaining({ detail: expect.stringContaining("time limit") }));
  });
  it("waits for the final transcript of a committed turn before renewing", async () => {
    const { recognition, socket, provider } = await connected(); mocks.packet?.(frame(30)); for (let i = 0; i < 4; i++) mocks.packet?.(frame(0));
    socket.message({ type: "input_audio_buffer.committed", item_id: "item_1" });
    await vi.advanceTimersByTimeAsync(20 * 60000); expect(Socket.instances).toHaveLength(1); expect(socket.close).not.toHaveBeenCalled();
    provider.final("Database means?"); await vi.advanceTimersByTimeAsync(1000);
    expect(Socket.instances).toHaveLength(2); recognition.stop();
  });
  it("clears an empty final's old start time before later speech", async () => {
    const { recognition, socket } = await connected(); mocks.packet?.(frame(30)); for (let i = 0; i < 4; i++) mocks.packet?.(frame(0));
    socket.message({ type: "input_audio_buffer.committed", item_id: "item_1" });
    socket.message({ type: "conversation.item.input_audio_transcription.completed", item_id: "item_1", transcript: "" }); await vi.advanceTimersByTimeAsync(11000);
    const now = Date.now(); mocks.packet?.(frame(30));
    socket.message({ type: "conversation.item.input_audio_transcription.completed", item_id: "item_2", transcript: "What is a list?" });
    expect(recognition.onresult).toHaveBeenLastCalledWith(expect.objectContaining({ audio_start_ms: now - 100 })); recognition.stop();
  });
});

describe("parallel startup", () => {
  it("requests the speech token while the microphone is still starting and is ready only when both are live", async () => {
    let micReady!: () => void; mocks.captureReady = new Promise<void>(resolve => { micReady = resolve; });
    const recognition = new StreamingRecognition(vi.fn(), vi.fn()); recognition.onerror = vi.fn(); recognition.start();
    await vi.advanceTimersByTimeAsync(0);
    expect(mocks.api).toHaveBeenCalledWith("/live/speech-ticket", expect.anything());
    const socket = Socket.instances.at(-1)!; socket.onopen?.(); socket.message({ type: "session.created" });
    let ready = false; void recognition.ready.then(() => { ready = true; });
    await vi.advanceTimersByTimeAsync(0); expect(ready).toBe(false);
    micReady(); await vi.advanceTimersByTimeAsync(0); expect(ready).toBe(true);
    recognition.stop();
  });
});
