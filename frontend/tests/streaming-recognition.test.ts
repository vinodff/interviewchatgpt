import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
const mocks = vi.hoisted(() => ({ api: vi.fn(), packet: null as null | ((value: ArrayBuffer) => void), stop: vi.fn(), capture: vi.fn(), captureReady: null as null | Promise<void> }));
vi.mock("../lib/api", async original => ({ ...await original<typeof import("../lib/api")>(), api: mocks.api }));
vi.mock("../lib/capture", () => ({ AudioCapture: class {
  ready = mocks.captureReady || Promise.resolve();
  constructor(...args: unknown[]) { mocks.capture(...args); mocks.packet = args[1] as typeof mocks.packet; }
  stop = mocks.stop;
} }));
import { StreamingRecognition } from "../lib/streaming-recognition";
import { ApiError } from "../lib/api";
class Socket {
  static OPEN = 1; static instances: Socket[] = [];
  readyState = 1; bufferedAmount = 0; binaryType = "";
  onopen: (() => void) | null = null; onclose: ((event?: { code: number; reason: string }) => void) | null = null; onerror: (() => void) | null = null;
  onmessage: ((event: { data: unknown }) => void) | null = null;
  send = vi.fn(); close = vi.fn();
  constructor(public url: string) { Socket.instances.push(this); }
  message(value: unknown) { this.onmessage?.({ data: JSON.stringify(value) }); }
}
const frame = (amplitude: number) => { const buffer = new ArrayBuffer(3201); const view = new DataView(buffer); for (let i = 0; i < 1600; i++) view.setInt16(i * 2 + 1, Math.round(amplitude * Math.sin(i / 6)), true); return buffer; };
beforeEach(() => { vi.useFakeTimers(); vi.clearAllMocks(); Socket.instances = []; mocks.captureReady = null; vi.stubGlobal("WebSocket", Socket); mocks.api.mockResolvedValue({ token: "auth_tokens/temporary-test", expires_at: Date.now() + 30 * 60000 }); });
afterEach(() => { vi.unstubAllGlobals(); vi.useRealTimers(); });
async function connected() {
  const recognition = new StreamingRecognition(vi.fn(), vi.fn()); recognition.onerror = vi.fn(); recognition.onresult = vi.fn(); recognition.onend = vi.fn(); recognition.start();
  await vi.advanceTimersByTimeAsync(0); const socket = Socket.instances.at(-1)!; socket.onopen?.(); socket.message({ setupComplete: {} }); await recognition.ready;
  return { recognition, socket };
}
describe("continuous streaming recognition", () => {
  it("starts capture in the gesture, buffers initial phonemes and sends boosted PCM after setup", async () => {
    const recognition = new StreamingRecognition(vi.fn(), vi.fn()); recognition.start(); expect(mocks.capture).toHaveBeenCalledOnce();
    mocks.packet?.(frame(30)); await vi.advanceTimersByTimeAsync(0); const socket = Socket.instances[0]; socket.onopen?.();
    expect(socket.send).toHaveBeenCalledOnce(); expect(socket.url).toContain("Constrained?access_token=auth_tokens%2F");
    socket.message({ setupComplete: {} }); await recognition.ready;
    const audio = JSON.parse(socket.send.mock.calls[1][0]).realtimeInput.audio;
    expect(audio.mimeType).toBe("audio/pcm;rate=16000");
    const pcm = Buffer.from(audio.data, "base64"); expect(pcm.length).toBe(3200); expect(Math.abs(pcm.readInt16LE(20))).toBeGreaterThan(100);
    recognition.stop(); expect(mocks.stop).toHaveBeenCalledOnce(); expect(socket.close).toHaveBeenCalledOnce();
  });
  it("replaces interim text, commits the final once and reuses capture at turn boundaries", async () => {
    const { recognition, socket } = await connected();
    socket.message({ serverContent: { interimInputTranscription: { text: "What is a list" } } });
    socket.message({ serverContent: { interimInputTranscription: { text: "What is a linked list?" } } });
    socket.message({ serverContent: { inputTranscription: { text: "What is a linked list?" } } });
    socket.message({ serverContent: { generationComplete: true } });
    expect(recognition.onresult).toHaveBeenCalledTimes(3); expect(recognition.onresult).toHaveBeenLastCalledWith(expect.objectContaining({ results: [{ 0: { transcript: "What is a linked list?" }, isFinal: true, length: 1 }] }));
    expect(recognition.onend).toHaveBeenCalledOnce(); recognition.start(); expect(mocks.capture).toHaveBeenCalledOnce(); recognition.stop();
  });
  it("signals a pause without stopping capture and keeps silence silent", async () => {
    const { recognition, socket } = await connected(); mocks.packet?.(frame(30)); for (let i = 0; i < 8; i++) mocks.packet?.(frame(0));
    const sent = socket.send.mock.calls.map(call => JSON.parse(call[0]));
    expect(sent.filter(value => value.realtimeInput?.audioStreamEnd)).toHaveLength(1);
    const silent = Buffer.from(sent.at(-1).realtimeInput.audio.data, "base64"); expect(silent.every(value => value === 0)).toBe(true);
    expect(mocks.stop).not.toHaveBeenCalled(); recognition.stop();
  });
  it("cancels token provisioning and ignores its late result on Stop", async () => {
    let resolve!: (value: unknown) => void; mocks.api.mockImplementation(() => new Promise(done => { resolve = done; }));
    const recognition = new StreamingRecognition(vi.fn(), vi.fn()); recognition.start(); await vi.advanceTimersByTimeAsync(0);
    const signal = mocks.api.mock.calls[0][1].signal; recognition.stop(); expect(signal.aborted).toBe(true);
    resolve({ token: "auth_tokens/late", expires_at: Date.now() + 10000 }); await vi.advanceTimersByTimeAsync(0); expect(Socket.instances).toHaveLength(0);
  });
  it.each(["broken", JSON.stringify({ error: { message: "private upstream details" } }), JSON.stringify({ serverContent: { inputTranscription: { text: 42 } } })])("stops with a safe explicit error for invalid messages", async raw => {
    const { recognition, socket } = await connected(); socket.onmessage?.({ data: raw });
    expect(recognition.onerror).toHaveBeenCalledWith({ error: "audio-capture", detail: expect.stringContaining("invalid response") }); expect(mocks.stop).toHaveBeenCalledOnce();
    expect(JSON.stringify(vi.mocked(recognition.onerror!).mock.calls)).not.toContain("private upstream");
  });
  it("bounds pending audio, handshake time and transport backpressure", async () => {
    const { recognition, socket } = await connected(); socket.bufferedAmount = 64001; mocks.packet?.(frame(30)); expect(recognition.onerror).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(6020); expect(recognition.onerror).toHaveBeenCalled();
    const pending = new StreamingRecognition(vi.fn(), vi.fn()); pending.onerror = vi.fn(); pending.start(); await vi.advanceTimersByTimeAsync(0); await vi.advanceTimersByTimeAsync(8000); expect(pending.onerror).toHaveBeenCalled();
    const full = await connected(); full.socket.bufferedAmount = 64001; for (let i = 0; i < 61; i++) mocks.packet?.(frame(30)); expect(full.recognition.onerror).toHaveBeenCalled();
  });
  it("survives a slow first connection by keeping only recent startup audio", async () => {
    const recognition = new StreamingRecognition(vi.fn(), vi.fn()); recognition.onerror = vi.fn(); recognition.start();
    // Seven seconds of audio before the first setup: more than the buffer holds and older than the stall limit.
    for (let i = 0; i < 70; i++) { mocks.packet?.(frame(30)); await vi.advanceTimersByTimeAsync(100); }
    const socket = Socket.instances.at(-1)!; socket.onopen?.(); socket.message({ setupComplete: {} }); await recognition.ready;
    await vi.advanceTimersByTimeAsync(200);
    expect(recognition.onerror).not.toHaveBeenCalled();
    const audio = socket.send.mock.calls.map(call => JSON.parse(call[0])).filter(value => value.realtimeInput?.audio);
    expect(audio.length).toBeGreaterThan(40); expect(audio.length).toBeLessThanOrEqual(50); recognition.stop();
  });
  it("detects the end of speech above steady room noise, so the provider finalizes at once", async () => {
    const { recognition, socket } = await connected();
    // Fan or street noise well above the fixed silence level, then a question, then the same noise.
    for (let i = 0; i < 20; i++) mocks.packet?.(frame(60 + (i % 3) * 5));
    for (let i = 0; i < 10; i++) mocks.packet?.(frame(3000));
    for (let i = 0; i < 6; i++) mocks.packet?.(frame(60 + (i % 3) * 5));
    const sent = socket.send.mock.calls.map(call => JSON.parse(call[0]));
    const ends = sent.flatMap((value, index) => value.realtimeInput?.audioStreamEnd ? [index] : []);
    // One end for the noise that started before the room was measured, one right after the question's last word.
    expect(ends.at(-1)).toBe(sent.length - 3); recognition.stop();
  });
  it("keeps quiet speech in a noisy room as speech instead of splitting the question", async () => {
    const { recognition, socket } = await connected();
    for (let i = 0; i < 20; i++) mocks.packet?.(frame(60));
    const before = socket.send.mock.calls.filter(call => JSON.parse(call[0]).realtimeInput?.audioStreamEnd).length;
    // Speech only about 2.5 times the noise floor, with softer syllables between louder ones.
    for (let i = 0; i < 30; i++) mocks.packet?.(frame(i % 2 ? 150 : 130));
    expect(socket.send.mock.calls.filter(call => JSON.parse(call[0]).realtimeInput?.audioStreamEnd)).toHaveLength(before); recognition.stop();
  });
  it("does not replay unacknowledged words on a broken connection", async () => {
    const { recognition, socket } = await connected(); mocks.packet?.(frame(30)); socket.onclose?.();
    expect(recognition.onerror).toHaveBeenCalledWith(expect.objectContaining({ detail: expect.stringContaining("repeat the last question") })); expect(mocks.stop).toHaveBeenCalledOnce();
  });
  it("says the service is down, not the microphone, when the provider refuses the account", async () => {
    const { recognition, socket } = await connected();
    socket.onclose?.({ code: 1011, reason: "Your prepayment credits are depleted. Please go to AI Studio to manage your project and billing." });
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
    await vi.advanceTimersByTimeAsync(0); const socket = Socket.instances.at(-1)!; socket.onopen?.(); socket.message({ setupComplete: {} }); await recognition.ready;
    // Setup plus the first batch of 10 backlog frames go out at once; the rest follow on the next ticks.
    expect(socket.send).toHaveBeenCalledTimes(11); mocks.packet?.(frame(100));
    await vi.advanceTimersByTimeAsync(520); expect(socket.send).toHaveBeenCalledTimes(27); expect(recognition.onerror).not.toHaveBeenCalled(); recognition.stop();
  });
  it("renews at a quiet boundary without releasing hardware or replaying old audio", async () => {
    const { recognition, socket } = await connected(); await vi.advanceTimersByTimeAsync(8 * 60000);
    expect(socket.close).toHaveBeenCalledOnce(); expect(Socket.instances).toHaveLength(2); expect(mocks.capture).toHaveBeenCalledOnce();
    mocks.packet?.(frame(30)); const next = Socket.instances[1]; next.onopen?.(); next.message({ setupComplete: {} }); expect(next.send).toHaveBeenCalledTimes(2); recognition.stop();
  });
  it("does not renew across unfinished audio and stops before provider expiration", async () => {
    const { recognition } = await connected(); mocks.packet?.(frame(30)); for (let i = 0; i < 5; i++) mocks.packet?.(frame(0));
    await vi.advanceTimersByTimeAsync(8 * 60000); expect(Socket.instances).toHaveLength(1);
    await vi.advanceTimersByTimeAsync(1.5 * 60000); expect(recognition.onerror).toHaveBeenCalled();
  });
  it("renews when the provider final arrives before the local pause detector", async () => {
    const { recognition, socket } = await connected(); mocks.packet?.(frame(30));
    socket.message({ voiceActivity: { type: "ACTIVITY_START", audioOffset: "0s" } });
    socket.message({ serverContent: { inputTranscription: { text: "What is DBMS?" } } });
    for (let i = 0; i < 4; i++) mocks.packet?.(frame(0));
    socket.message({ voiceActivity: { type: "ACTIVITY_END", audioOffset: "0.5s" } });
    await vi.advanceTimersByTimeAsync(8 * 60000); expect(Socket.instances).toHaveLength(2); recognition.stop();
  });
  it("acknowledges an empty finalized non-speech segment but rejects lost interim text", async () => {
    const { recognition, socket } = await connected(); mocks.packet?.(frame(30)); for (let i = 0; i < 4; i++) mocks.packet?.(frame(0));
    socket.message({ voiceActivity: { type: "ACTIVITY_START", audioOffset: "0s" } });
    socket.message({ serverContent: { inputTranscription: { text: "" } } }); socket.message({ voiceActivity: { type: "ACTIVITY_END", audioOffset: "0.5s" } }); await vi.advanceTimersByTimeAsync(8 * 60000);
    expect(Socket.instances).toHaveLength(2); recognition.stop();
    const next = await connected(); next.socket.message({ serverContent: { interimInputTranscription: { text: "What is Python?" } } }); next.socket.message({ serverContent: { inputTranscription: { text: "" } } }); expect(next.recognition.onerror).toHaveBeenCalled();
  });
  it("does not let a delayed final and cloud end acknowledge newer audio", async () => {
    const { recognition, socket } = await connected(); mocks.packet?.(frame(30)); for (let i = 0; i < 4; i++) mocks.packet?.(frame(0));
    for (let i = 0; i < 6; i++) mocks.packet?.(frame(30));
    socket.message({ serverContent: { inputTranscription: { text: "First question?" } } });
    socket.message({ voiceActivity: { type: "ACTIVITY_END", audioOffset: "0.5s" } });
    for (let i = 0; i < 4; i++) mocks.packet?.(frame(0));
    await vi.advanceTimersByTimeAsync(8 * 60000); expect(Socket.instances).toHaveLength(1); expect(socket.close).not.toHaveBeenCalled();
    socket.message({ goAway: { timeLeft: "30s" } }); expect(recognition.onerror).toHaveBeenCalled(); expect(Socket.instances).toHaveLength(1);
  });
  it("clears an empty final's old start time before later speech", async () => {
    const { recognition, socket } = await connected(); mocks.packet?.(frame(30)); for (let i = 0; i < 4; i++) mocks.packet?.(frame(0));
    socket.message({ serverContent: { inputTranscription: { text: "" } } }); await vi.advanceTimersByTimeAsync(11000);
    const now = Date.now(); mocks.packet?.(frame(30)); socket.message({ serverContent: { inputTranscription: { text: "What is a list?" } } });
    expect(recognition.onresult).toHaveBeenLastCalledWith(expect.objectContaining({ audio_start_ms: now - 100 })); recognition.stop();
  });
  it("waits for the authoritative final when cloud END arrives first", async () => {
    const { recognition, socket } = await connected(); mocks.packet?.(frame(30)); for (let i = 0; i < 4; i++) mocks.packet?.(frame(0));
    socket.message({ voiceActivity: { type: "ACTIVITY_START", audioOffset: "0s" } });
    socket.message({ voiceActivity: { type: "ACTIVITY_END", audioOffset: "0.5s" } });
    await vi.advanceTimersByTimeAsync(8 * 60000); expect(Socket.instances).toHaveLength(1); expect(socket.close).not.toHaveBeenCalled();
    socket.message({ serverContent: { inputTranscription: { text: "Database means?" } } }); await vi.advanceTimersByTimeAsync(1000);
    expect(Socket.instances).toHaveLength(2); recognition.stop();
  });
});

describe("parallel startup", () => {
  it("requests the speech token while the microphone is still starting and is ready only when both are live", async () => {
    let micReady!: () => void; mocks.captureReady = new Promise<void>(resolve => { micReady = resolve; });
    const recognition = new StreamingRecognition(vi.fn(), vi.fn()); recognition.onerror = vi.fn(); recognition.start();
    await vi.advanceTimersByTimeAsync(0);
    expect(mocks.api).toHaveBeenCalledWith("/live/speech-ticket", expect.anything());
    const socket = Socket.instances.at(-1)!; socket.onopen?.(); socket.message({ setupComplete: {} });
    let ready = false; void recognition.ready.then(() => { ready = true; });
    await vi.advanceTimersByTimeAsync(0); expect(ready).toBe(false);
    micReady(); await vi.advanceTimersByTimeAsync(0); expect(ready).toBe(true);
    recognition.stop();
  });
});
