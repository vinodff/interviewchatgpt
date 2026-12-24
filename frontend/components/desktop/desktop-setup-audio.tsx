"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import type { MutableRefObject } from "react";
import { ChevronDown, Mic } from "lucide-react";
import { DesktopAudioCapture, listMicrophones, meterPosition, type DesktopAudioLevels } from "@/lib/desktop-audio";
import type { DesktopCapabilities } from "@/lib/desktop-bridge";
import type { DesktopSetup } from "@/lib/desktop-setup";
import { FieldLabel, Notice } from "./desktop-ui";

type Props = {
  web?: boolean;
  setup: DesktopSetup;
  capabilities: DesktopCapabilities;
  onChange: (setup: DesktopSetup) => void;
  /** Set to this panel's stop-test function, so Start can free the devices first. */
  stopRef?: MutableRefObject<(() => void) | null>;
};

const LEVEL_POLL_MS = 80;
const SYSTEM_AUDIO_HELP: Record<DesktopCapabilities["systemAudio"], string> = {
  loopback: "System audio is what you hear: the interviewer’s voice from your speakers or headphones.",
  picker: "When you start, macOS asks which screen to share. Turn on audio sharing so the interviewer’s voice is heard.",
  none: "System audio isn’t available on this computer. Use speakers so your microphone can hear the interviewer.",
};

function Meter({ label, level, unavailable }: { label: string; level: number | null; unavailable?: string }) {
  const position = meterPosition(level);
  return <div className="iwd-meter-row">
    <span>{label}</span>
    <div className="iwd-meter" role="meter" aria-label={`${label} level`} aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(position * 100)}><i style={{ transform: `scaleX(${position})` }} /></div>
    <small>{unavailable ? "Off" : level === null ? "--" : position < 0.12 ? "Quiet" : "Good"}</small>
  </div>;
}

/**
 * Microphone choice and a level test, under "More options". The test capture stops before a session
 * starts (stopRef), so the session's own capture gets the devices.
 */
export function AudioCheck({ setup, capabilities, onChange, stopRef, web }: Props) {
  const [microphones, setMicrophones] = useState<Array<{ id: string; label: string }>>([]);
  const [levels, setLevels] = useState<DesktopAudioLevels>({ microphone: null, system: null });
  const [testing, setTesting] = useState(false);
  const [problems, setProblems] = useState<string[]>([]);
  const test = useRef<DesktopAudioCapture | null>(null);
  const poll = useRef<ReturnType<typeof setInterval> | null>(null);
  const includeSystem = capabilities.systemAudio !== "none";

  const refreshMicrophones = useCallback(() => { void listMicrophones().then(setMicrophones).catch(() => undefined); }, []);
  const stopTest = useCallback(() => {
    if (poll.current) clearInterval(poll.current);
    poll.current = null;
    test.current?.stop(); test.current = null;
    setTesting(false); setLevels({ microphone: null, system: null });
  }, []);
  useEffect(() => { refreshMicrophones(); return stopTest; }, [refreshMicrophones, stopTest]);
  useEffect(() => { if (stopRef) stopRef.current = stopTest; return () => { if (stopRef) stopRef.current = null; }; }, [stopRef, stopTest]);
  useEffect(() => {
    if (!web || !testing) return;
    const stopIfHidden = () => { if (document.hidden) stopTest(); };
    document.addEventListener("visibilitychange", stopIfHidden);
    window.addEventListener("interviewpilot:app-background", stopTest);
    return () => {
      document.removeEventListener("visibilitychange", stopIfHidden);
      window.removeEventListener("interviewpilot:app-background", stopTest);
    };
  }, [web, testing, stopTest]);

  function startTest(microphoneId = setup.microphoneId) {
    stopTest();
    setProblems([]);
    try {
      const capture = new DesktopAudioCapture(null, message => { setProblems([message]); stopTest(); }, { microphoneId: microphoneId || undefined, includeMicrophone: true, includeSystem });
      test.current = capture; setTesting(true);
      capture.ready.then(() => {
        if (test.current !== capture) return;
        setProblems(Object.values(capture.problems).filter((value): value is string => Boolean(value)));
        refreshMicrophones();
        poll.current = setInterval(() => setLevels(capture.levels()), LEVEL_POLL_MS);
      }, (error: unknown) => {
        if (test.current !== capture) return;
        setProblems([error instanceof Error ? error.message : "Audio could not start."]); stopTest();
      });
    } catch (error) { setProblems([error instanceof Error ? error.message : "Audio could not start."]); }
  }

  const picker = <div className="iwd-field">
      <FieldLabel htmlFor="iwd-mic">Microphone</FieldLabel>
      <div className="iwd-select"><select id="iwd-mic" value={setup.microphoneId} onChange={event => { onChange({ ...setup, microphoneId: event.target.value }); if (testing) startTest(event.target.value); }}>
        <option value="">Default microphone</option>
        {microphones.map(microphone => <option key={microphone.id} value={microphone.id}>{microphone.label}</option>)}
      </select><ChevronDown size={14} aria-hidden="true" /></div>
    </div>;
  if (web) return <section className="web-mic" aria-label="Microphone check">
    <div><Mic size={18} aria-hidden="true" /><strong>Room microphone</strong>
      <button type="button" className="iwd-btn iwd-btn-soft" onClick={() => testing ? stopTest() : startTest()}>{testing ? "Stop test" : "Test mic"}</button>
    </div>
    <p>Place your device near the speaker or laptop. Keep this page open while listening.</p>
    {testing && <Meter label="Mic" level={levels.microphone} />}
    {(microphones.length > 1 || setup.microphoneId) && picker}
    {problems.map(problem => <Notice key={problem} tone="error">{problem}</Notice>)}
  </section>;
  return <section className="iwd-panel" aria-labelledby="iwd-audio-title">
    <h2 id="iwd-audio-title">Audio</h2>
    {picker}
    <Meter label="Mic" level={levels.microphone} />
    <Meter label="System" level={levels.system} unavailable={!includeSystem ? "Unavailable" : undefined} />
    <p className="iwd-hint">{SYSTEM_AUDIO_HELP[capabilities.systemAudio]}</p>
    {problems.map(problem => <Notice key={problem} tone="error">{problem}</Notice>)}
    <div className="iwd-test-row">
      <button type="button" className="iwd-btn iwd-btn-soft" onClick={() => testing ? stopTest() : startTest()}>{testing ? "Stop test" : "Test audio"}</button>
      <button type="button" className="iwd-link" onClick={() => { stopTest(); setProblems([]); onChange({ ...setup, microphoneId: "" }); }}>Reset</button>
    </div>
  </section>;
}
