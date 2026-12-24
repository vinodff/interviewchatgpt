"use client";

import { useState } from "react";
import { practiceQuestions, scoreCriteria } from "@/lib/blog/practice-questions";

export function MockScorecard() {
  const [index, setIndex] = useState(0);
  const [scores, setScores] = useState<Record<number, number[]>>({});
  const [shareNote, setShareNote] = useState("");
  const current = practiceQuestions[index];
  const marks = scores[index] ?? scoreCriteria.map(() => -1);
  const complete = marks.every(mark => mark >= 0);
  const weakest = marks.indexOf(Math.min(...marks));

  async function share() {
    const url = new URL(window.location.pathname, window.location.origin);
    url.hash = "question-" + (index + 1);
    try {
      if (navigator.share) {
        await navigator.share({ title: "InterviewWin mock interview", text: current.question, url: url.href });
        return;
      }
      await navigator.clipboard.writeText(url.href);
      setShareNote("Question link copied.");
    } catch (err) {
      if (!(err instanceof Error && err.name === "AbortError")) setShareNote(url.href);
    }
  }

  return <section className="practice-panel" aria-label="Mock interview scorecard">
    <label>Choose a question
      <select value={index} onChange={e => { setIndex(Number(e.target.value)); setShareNote(""); }}>
        {practiceQuestions.map(({ topic }, i) => <option key={topic} value={i}>{i + 1}. {topic}</option>)}
      </select>
    </label>
    <div className="practice-result" aria-live="polite">
      <strong>{current.question}</strong>
      <span>{current.followUp}</span>
    </div>
    {scoreCriteria.map(({ name, goal }, i) => <div key={name} role="group" aria-label={name}>
      <strong>{name}</strong> · {goal}
      <div className="practice-actions">
        {["Missing", "Partial", "Clear"].map((label, mark) =>
          <button type="button" key={label} aria-pressed={marks[i] === mark}
            onClick={() => setScores({ ...scores, [index]: marks.map((old, j) => i === j ? mark : old) })}>
            {mark} · {label}
          </button>)}
      </div>
    </div>)}
    <div className="practice-result" role="status">
      {complete ? <>
        <strong>{marks.reduce((sum, mark) => sum + mark, 0)} / 6</strong>
        {marks[weakest] < 2 ? scoreCriteria[weakest].goal : "Try the follow-up without looking at your notes."}
        <span>{current.cue}</span>
      </> : "Rate all three parts of your answer to see what to practise next."}
    </div>
    <div className="practice-actions">
      <button type="button" onClick={share}>Share question</button>
      <button type="button" onClick={() => setScores({ ...scores, [index]: scoreCriteria.map(() => -1) })}>Reset this score</button>
    </div>
    <span className="practice-hint" aria-live="polite" style={{ overflowWrap: "anywhere" }}>
      {shareNote || "Scores stay on this page until you leave or reload. Shared links include only the question number."}
    </span>
  </section>;
}
