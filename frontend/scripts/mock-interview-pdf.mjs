import { chromium } from "playwright";
import { practiceQuestions, scoreCriteria } from "../lib/blog/practice-questions.ts";

const browser = await chromium.launch();
try {
  const page = await browser.newPage();
  const header = n => `<header><b>InterviewWin</b> CAMPUS PRACTICE &nbsp; / &nbsp; 0${n}</header>`;
  const footer = `<footer>Try the interactive scorecard &nbsp; <a href="https://www.interviewwin.live/blog/mock-interview-questions">interviewwin.live/blog/mock-interview-questions</a></footer>`;
  await page.setContent(`<!doctype html><html lang="en"><title>Mock interview questions and scorecard | InterviewWin</title>
  <style>
  @page { size:A4; margin:0 }
  * { box-sizing:border-box }
  body { margin:0; font:11pt/1.35 Arial,sans-serif; color:#163e3a }
  article { width:210mm;height:296mm; padding:14mm 16mm; display:flex; flex-direction:column; break-after:page }
  article:last-child { break-after:auto }
  header,footer {display:flex;justify-content:space-between;align-items:center;font-size:10pt}
  header {letter-spacing:1.1pt;color:#0e6558}
  header b { font-size:16pt;letter-spacing:-.5pt }
  footer {border-top:2px solid;padding-top:10pt;margin-top:auto}
  a {color:#0e6558}
  h1 {font: bold 26pt Georgia; margin:17pt 0 4pt;letter-spacing:-.7pt}
  p {margin:4pt 0 10pt}
  section {padding:8pt 0;border-top:1px solid #b5cbc3;display:grid;grid-template-columns:32pt auto;gap:4pt}
  section span {color:#0e6558;font:italic 17pt Georgia}
  strong {display:block;margin-bottom:2pt}
  aside {background:#eef6eb;padding:10pt 14pt;margin:5pt 0 12pt}
  h2 {font-size:13pt;margin:12pt 0 7pt}
  .line {height:32pt;border-bottom:1px solid #99ada7;color:#47605b;font-size:10pt;padding-top:6pt}
  .marks {display:flex;justify-content:space-between}
  </style>
  <article>${header(1)}
  <h1>Ten mock interview questions</h1>
  <p>Choose a role and three questions in one minute. Allow a minute per answer and another for each follow-up. Swap roles after six minutes. Use the final two minutes for feedback.</p>
  ${practiceQuestions.map(({question,followUp},i)=>`<section><span>${String(i+1).padStart(2,"0")}</span><div><strong>${question}</strong>${followUp}</div></section>`).join("")}
  ${footer}</article>
  <article>${header(2)}
  <h1>Peer feedback scorecard</h1>
  <p>Name ___________________________ &nbsp; Target role ______________________________</p>
  <aside><strong>0 &nbsp; Missing &nbsp; &nbsp; &nbsp; 1 &nbsp; Partial &nbsp; &nbsp; &nbsp; 2 &nbsp; Clear</strong>
  ${scoreCriteria.map(({name,goal})=>`<div><b>${name}</b> &nbsp; ${goal}</div>`).join("")}</aside>
  ${[1,2,3].map(n=>`<h2>Answer ${n} &nbsp; / &nbsp; Question number _____</h2>
  <div class="marks"><b>Focus ___ / 2</b><b>Detail ___ / 2</b><b>Reasoning ___ / 2</b><b>Total ___ / 6</b></div>
  <div class="line">A specific detail I remember</div><div class="line">One change to try next time</div>`).join("")}
  <h2>Last two minutes</h2>
  <p>Take a minute each. Read your partner one detail you remember. Suggest one change, then ask them to retry their opening sentence.</p>
  <div class="line">My new first sentence</div>
  ${footer}</article></html>`);
  await page.pdf({ path: "public/interviewwin-mock-interview.pdf", preferCSSPageSize: true, printBackground: true, tagged: true });
} finally {
  await browser.close();
}
