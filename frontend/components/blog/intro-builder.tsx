"use client";

import { GuideLink } from "./guide-link";
import { useEffect, useRef, useState } from "react";
import { ArrowRight, Check, Copy, Timer } from "lucide-react";
import { draftIntro, speakingTime, type Intro } from "@/lib/practice-tools";
import { FREE_MONTHLY_MINUTES } from "@/lib/plans";

const profiles = {
  Fresher: {
    opening: "I’m studying ", goal: "I’m looking for a role where I can ",
    sample: { background: "computer science in my final year", work: "I built a timetable checker for our class after we missed a room change", result: "It caught two timetable clashes before the next term started", goal: "build tools that people use every day" },
    probe: "How did you check your project worked for other people?",
  },
  Experienced: {
    opening: "I work in ", goal: "My next step is to ",
    sample: { background: "customer support for a payments company", work: "I rewrote the instructions for refunds after seeing the same question every morning", result: "Our team now uses that guide to train new starters", goal: "take ownership of customer education" },
    probe: "What changed for your team, and how did you measure it?",
  },
  "Career change": {
    opening: "I started out in ", goal: "Now I want to move into ",
    sample: { background: "retail sales", work: "I taught myself SQL to see which products customers were returning", result: "We spotted a sizing issue and updated the product descriptions", goal: "data analysis so I can answer questions like that full time" },
    probe: "Which skill from your last role would help most in this one?",
  },
};

type Profile = keyof typeof profiles;
const fields: (keyof Intro)[] = ["background", "work", "result", "goal"];
const empty = { background: "", work: "", result: "", goal: "" };

function Practice({ initial, question }: { initial: string; question: string }) {
  const [text, setText] = useState(initial);
  const [pace, setPace] = useState(130);
  const [start, setStart] = useState<number | null>(null);
  const [elapsed, setElapsed] = useState(0);
  const [copy, setCopy] = useState("");
  const draft = useRef<HTMLTextAreaElement>(null);
  const { words, seconds } = speakingTime(text, pace);
  useEffect(() => {
    draft.current?.focus();
  }, []);
  useEffect(() => {
    if (start === null) return;
    const timer = window.setInterval(() => setElapsed(Math.floor((performance.now() - start) / 1000)), 250);
    return () => window.clearInterval(timer);
  }, [start]);

  async function copyDraft() {
    try {
      await navigator.clipboard.writeText(text);
      setCopy("Copied");
    } catch {
      draft.current?.select();
      setCopy("Text selected. Use your device’s Copy command.");
    }
  }
  return <div className="practice-draft">
    <label>Make it sound like you
      <textarea ref={draft} rows={6} maxLength={2500} value={text} onChange={e => { setText(e.target.value); setCopy(""); }} />
    </label>
    <div className="practice-actions">
      <span>{words} words · about {seconds} sec</span>
      <select aria-label="Speaking pace" value={pace} onChange={e => setPace(Number(e.target.value))}>
        {[110, 130, 150].map(rate => <option key={rate} value={rate}>{rate} words/min</option>)}
      </select>
    </div>
    <div className="practice-actions">
      <button type="button" disabled={!words} onClick={copyDraft}>{copy === "Copied" ? <Check /> : <Copy />}Copy draft</button>
      <button type="button" onClick={() => {
        if (start === null) { setElapsed(0); setStart(performance.now()); }
        else { setElapsed(Math.floor((performance.now() - start) / 1000)); setStart(null); }
      }}><Timer />{start === null ? "Start timer" : "Stop timer"}</button>
      <span role="timer">{elapsed}s</span>
    </div>
    <p role="status">{copy}</p>
    <div className="practice-result"><strong>Try a follow-up</strong><p>{question}</p>
      <GuideLink href="/interview?view=live&signup=1">Practise live with {FREE_MONTHLY_MINUTES} free minutes a month →</GuideLink>
      <p className="practice-hint">Copy the draft first. Your text stays on this page.</p>
    </div>
  </div>;
}

export function IntroBuilder() {
  const [profile, setProfile] = useState<Profile>("Fresher");
  const [inputs, setInputs] = useState<Record<Profile, Intro>>({ Fresher: empty, Experienced: empty, "Career change": empty });
  const [generated, setGenerated] = useState("");
  const current = profiles[profile];
  const input = inputs[profile];
  const update = (next: Intro) => { setInputs({ ...inputs, [profile]: next }); setGenerated(""); };
  const labels = { background: current.opening, work: "What did you do? Start with “I”", result: "What changed as a result?", goal: current.goal };
  return <section className="practice-panel intro-tool" aria-label="Introduction builder">
    <div className="practice-label">Build your answer</div>
    <div className="practice-actions">
      {(Object.keys(profiles) as Profile[]).map(name => <button key={name} type="button" aria-pressed={name === profile}
        onClick={() => { if (name !== profile) { setProfile(name); setGenerated(""); } }}>{name}</button>)}
    </div>
    <form key={profile} autoComplete="off" onSubmit={event => {
      event.preventDefault();
      const missing = fields.findIndex(field => !input[field].trim());
      if (missing >= 0) {
        const el = event.currentTarget.querySelectorAll("textarea")[missing];
        el.setCustomValidity("Add a detail in your own words.");
        el.reportValidity();
        el.setCustomValidity("");
        return;
      }
      setGenerated(draftIntro({ ...input, background: current.opening + input.background.trim(), goal: current.goal + input.goal.trim() }));
    }}>
      {fields.map(field => <label key={field}>{labels[field]}
        <textarea rows={field === "work" ? 2 : 1} required maxLength={350} placeholder={current.sample[field]} value={input[field]}
          onChange={event => update({ ...input, [field]: event.target.value })} />
      </label>)}
      <div className="practice-actions">
        <button type="submit" className="practice-build">Build my answer <ArrowRight /></button>
        {fields.every(field => !input[field]) ? <button type="button" onClick={() => update(current.sample)}>Try an example</button>
          : <button type="button" onClick={() => update(empty)}>Clear fields</button>}
      </div>
    </form>
    <p className="practice-hint">Uses your own words in a template. No microphone, résumé or sign-in needed. Editing the four fields resets the draft.</p>
    {generated && <Practice initial={generated} question={current.probe} />}
  </section>;
}
