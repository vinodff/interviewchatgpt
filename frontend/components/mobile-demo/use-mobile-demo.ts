"use client";
import { useEffect, useMemo, useRef, useState } from "react";
import type { ReaderCompletion, ReaderSpeech } from "@/components/answer-reader";
import { answerChunks, buildDemoScript, demoClipSeconds, demoRoundMs, DEMO_TIMING, type DemoSpeaker, type DemoStep } from "@/lib/desktop-demo";
import { MOBILE_ANSWERS, MOBILE_LINES } from "@/lib/mobile-demo-script";
import type { Transcript } from "@/lib/protocol";

/**
 * A scripted live session for the phone preview, shaped like the web app's live state. No microphone,
 * network or AI is involved. Time runs on its own clock, which stands still while the preview is off
 * screen or the tab is hidden, so the laptop's call clip and the phone stay in step.
 */
const TICK_MS = 50;
/** Caps one tick, so a throttled background tab resumes where it was instead of jumping ahead. */
const MAX_TICK_MS = 120;
/** The transcript panel keeps the latest exchange, so it stays in view on the small screen. */
const KEEP_TURNS = 2;

export type MobilePhase = "idle" | "connecting" | "listening" | "ended";
export type MobileDemoState = {
  phase: MobilePhase;
  /** Session time, for the dock's clock. */
  seconds: number;
  question: string;
  keywords: readonly string[];
  /** Time to the answer's first words, once they arrive (ms). */
  latency: number | null;
  answer: string;
  answering: boolean;
  generation: string | null;
  /** Set when an answer is complete, so the reading guide starts (AnswerReader). */
  completion: ReaderCompletion | null;
  /** The candidate's latest words, which the reading guide follows. */
  speech: ReaderSpeech | null;
  transcripts: readonly Transcript[];
  questions: number;
  firstTokenMs: number | null;
};

export type MobileDemo = {
  state: MobileDemoState;
  /** Who is talking in the script, for the call's speaking rings. */
  speaker: DemoSpeaker | null;
  /** Starts a session, or restarts a running one from the top. */
  begin(): void;
  end(): void;
  /** Keep answer: while on, new questions do not replace the answer on screen. */
  setLocked(locked: boolean): void;
  /** Where the laptop's call clip should be right now (seconds). */
  clipSeconds(): number;
};

const IDLE: MobileDemoState = {
  phase: "idle", seconds: 0, question: "", keywords: [], latency: null, answer: "", answering: false, generation: null,
  completion: null, speech: null, transcripts: [], questions: 0, firstTokenMs: null,
};

type Task = { at: number; run: () => void };

export function useMobileDemo({ paused }: { paused: boolean }): MobileDemo {
  const [state, setState] = useState<MobileDemoState>(IDLE);
  const [speaker, setSpeaker] = useState<DemoSpeaker | null>(null);
  const [running, setRunning] = useState(false);
  const clock = useRef(0);
  const tasks = useRef<Task[]>([]);
  const locked = useRef(false);
  const generations = useRef(0);
  const speechCount = useRef(0);
  const lastSpeech = useRef<ReaderSpeech | null>(null);
  const pausedRef = useRef(paused);
  useEffect(() => { pausedRef.current = paused; }, [paused]);

  // One interval drives the whole script while a session runs.
  useEffect(() => {
    if (!running) return;
    let last = performance.now();
    const timer = window.setInterval(() => {
      const now = performance.now();
      const elapsed = Math.min(now - last, MAX_TICK_MS);
      last = now;
      if (pausedRef.current || document.hidden) return;
      const before = Math.floor(clock.current / 1000);
      clock.current += elapsed;
      while (tasks.current.length && tasks.current[0].at <= clock.current) {
        const [task, ...rest] = tasks.current;
        tasks.current = rest;
        task.run();
      }
      const seconds = Math.floor(clock.current / 1000);
      if (seconds !== before) setState(current => ({ ...current, seconds }));
    }, TICK_MS);
    return () => window.clearInterval(timer);
  }, [running]);

  const session = useMemo(() => {
    /** Run at script time `at`. Same-time tasks run in the order they were added. */
    const scheduleAt = (at: number, run: () => void) => {
      tasks.current = [...tasks.current, { at, run }].sort((a, b) => a.at - b.at);
    };
    /** Changes the state only while `generation` is still the answer on screen. */
    const forAnswer = (generation: string, change: (current: MobileDemoState) => MobileDemoState) =>
      setState(current => current.generation === generation ? change(current) : current);

    const upsertTranscript = (turn: Transcript) => setState(current => ({
      ...current,
      transcripts: current.transcripts.some(item => item.id === turn.id)
        ? current.transcripts.map(item => item.id === turn.id ? turn : item)
        : [...current.transcripts, turn].slice(-KEEP_TURNS),
    }));

    /** A detected question: the card updates and the answer streams in, unless Keep answer is on. */
    const ask = (index: number) => {
      if (locked.current) return;
      const prepared = MOBILE_ANSWERS[index];
      generations.current += 1;
      const generation = `mobile-${generations.current}`;
      setState(current => ({
        ...current, question: prepared.question, keywords: prepared.keywords, latency: null,
        answer: "", answering: true, generation, completion: null,
      }));
      const chunks = answerChunks(prepared.answer);
      const first = clock.current + prepared.latencyMs;
      scheduleAt(first, () => forAnswer(generation, current => ({ ...current, latency: prepared.latencyMs })));
      chunks.forEach((chunk, count) => scheduleAt(first + count * DEMO_TIMING.chunkMs,
        () => forAnswer(generation, current => ({ ...current, answer: current.answer + chunk }))));
      scheduleAt(first + chunks.length * DEMO_TIMING.chunkMs, () => forAnswer(generation, current => ({
        ...current, answer: prepared.answer, answering: false, questions: current.questions + 1, firstTokenMs: prepared.latencyMs,
        completion: { generation, sequence: speechCount.current, baseline: lastSpeech.current },
      })));
    };

    /** `round` counts repeats of the conversation, so each round's lines are new transcript lines. */
    const runStep = (step: DemoStep, round: number) => {
      switch (step.type) {
        case "listening":
          setState(current => ({ ...current, phase: "listening" }));
          return;
        case "speech": {
          setSpeaker(step.final ? null : step.role);
          const id = `line-${round}-${step.line}`;
          upsertTranscript({ id, role: step.role, text: step.text, final: step.final });
          if (step.role === "user") {
            speechCount.current += 1;
            const speech: ReaderSpeech = { sequence: speechCount.current, id, role: "user", text: step.text };
            lastSpeech.current = speech;
            setState(current => ({ ...current, speech }));
          }
          return;
        }
        case "ask":
          ask(step.answer);
      }
    };

    /** Queue one round from script time `start`, and the next round where it ends, so it stays in step with the clip. */
    const playRound = (round: number, start: number) => {
      const script = buildDemoScript(MOBILE_LINES);
      const skip = round === 0 ? 0 : DEMO_TIMING.startup;
      script.filter(step => round === 0 || step.type !== "listening")
        .forEach(step => scheduleAt(start + step.at - skip, () => runStep(step, round)));
      const end = start + demoRoundMs(script) + DEMO_TIMING.startup - skip;
      scheduleAt(end, () => playRound(round + 1, end));
    };

    const begin = () => {
      clock.current = 0; tasks.current = []; locked.current = false;
      generations.current = 0; speechCount.current = 0; lastSpeech.current = null;
      playRound(0, 0);
      setState({ ...IDLE, phase: "connecting" }); setSpeaker(null); setRunning(true);
    };
    const end = () => {
      tasks.current = [];
      setRunning(false); setSpeaker(null);
      setState(current => ({ ...current, phase: "ended", answering: false }));
    };
    return {
      begin, end,
      setLocked: (on: boolean) => { locked.current = on; },
      clipSeconds: () => demoClipSeconds(clock.current, MOBILE_LINES),
    };
  }, []);

  return { state, speaker, ...session };
}
