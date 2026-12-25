export const sampleResume = [
  "Asha • Hyderabad • candidate@example.com",
  "Experience",
  "Support analyst intern, 2025",
  "Built a SQL report to find duplicate orders and checked 240 records with the operations team.",
  "Reduced weekly reporting time from 3 hours to 45 minutes by automating spreadsheet imports.",
  "Projects",
  "Designed a dashboard in Excel to show unresolved requests by age.",
  "Skills",
  "SQL, Excel, Python",
  "Education",
  "BSc Computer Science, 2025",
].join("\n");

export const sampleJob = "Data analyst with SQL, Excel, dashboard design, stakeholder communication, Power BI and data quality checks. Experience building reports in Python.";
export const starSample = [
  "During a campus workshop, two students booked the last seat at once.",
  "I had to prevent duplicate bookings before registration reopened.",
  "I moved the availability check to the server because both browsers had shown a free seat. I asked a teammate to submit at the same time as me.",
  "Across ten repeat tests, one person got a seat and the other joined the waiting list.",
];

const words = (s: string) => s.trim().split(/\s+/).filter(Boolean);
const lines = (s: string) => s.split(/\n+/).map(x => x.replace(/^[\s•●*\-–]+/, "").trim()).filter(Boolean);
const action = /\b(built|wrote|tested|created|led|solved|designed|implemented|developed|delivered|fixed|analysed|analyzed|automated|managed|coordinated|launched|reduced|improved|increased|maintained|tracked|trained|organised|organized|prepared|supported|resolved|debugged|planned|integrated|processed|presented)\b/i;
const evidence = /(?:\d+(?:\.\d+)?\s*(?:%|hours?|minutes?|seconds?|users?|orders?|requests?|records?|people|customers?|tests?|cases?|students?|tickets?|ms\b|days?|weeks?|projects?)|(?:₹|\$)\s*\d+|\b(?:doubled|halved)\b)/i;

export function checkResume(text: string) {
  const rows = lines(text);
  const headings = (pattern: RegExp) => rows.some(line => line.length < 65 && pattern.test(line));
  const long = rows.filter(row => words(row).length > 35);
  const checks: [string, boolean, string][] = [
    ["Contact", /[^\s@]+@[^\s@]+\.[^\s@]+|(?:\+?\d[\s()-]*){10}/.test(text), "Include a way to reach you in the submitted version. Skip this if you removed personal details here."],
    ["Work or projects", headings(/\b(experience|internships?|employment|projects?|work history)\b/i), "Give your experience or project work a clear heading."],
    ["Skills", headings(/\b(skills|competencies|technologies|toolkit)\b/i), "Group your strongest job-relevant skills under a clear label."],
    ["Education or training", headings(/\b(education|certifications?|training|qualifications?|courses?)\b/i), "Label completed qualifications or relevant training."],
    ["Ownership", rows.some(row => action.test(row) && words(row).length >= 5), "Try a line starting with what you built, checked or changed."],
    ["Evidence", rows.some(row => evidence.test(row) && words(row).length >= 4), "Where possible, add real scale, time or volume. An observable outcome can also work."],
    ["Readable lines", long.length === 0, "Split long lines into a decision and a result. Start with “" + (long[0] || "").slice(0, 72) + "…”"],
  ];
  return { checks, count: checks.filter(([,ok]) => ok).length, words: words(text).length };
}

const noise = new Set(("and are all any can our you the for with who this that from have will your job work team working years year months role candidate candidates position strong good great best including plus join experience required requirements qualifications skills ability knowledge using use must should such able well needs about looking need preferred like related minimum other employer opportunity responsibilities description level new they has into flexible similar across company seeking based within demonstrated excellent would more than also proven essential understanding ideal please apply applications equal benefits salary both their support us an is to as in of on or at by a i").split(" "));
function tokens(s: string) {
  return s.toLowerCase().normalize("NFKC").replace(/\bpower\s+bi\b/g,"powerbi")
    .match(/\.net\b|[\p{L}][\p{L}\p{N}]*(?:[.][\p{L}]+)*(?:\+\+|#)?/gu) || [];
}

export function keywordMatch(resume: string, job: string) {
  const present = new Set(tokens(resume));
  const counts = new Map<string,number>();
  for (const term of tokens(job)) {
    if (noise.has(term) || (term.length < 3 && !/^(r|c|c#|ai|ui|ux|qa|go|hr|js|bi|ml|it)$/.test(term))) continue;
    counts.set(term, (counts.get(term) ?? 0) + 1);
  }
  const terms = [...counts.keys()].sort((a,b) => counts.get(b)! - counts.get(a)!).slice(0, 24);
  const matched = terms.filter(term => present.has(term));
  return { matched, missing: terms.filter(term => !present.has(term)), total: terms.length,
    percent: terms.length ? Math.round(100 * matched.length / terms.length) : null };
}

export function projectQuestions(text: string) {
  const pool = lines(text).flatMap(line => line.split(/(?<=[.!?])\s+/)).filter(s => words(s).length >= 4 && !/@|https?:\/\/|(?:\d[ -]*){9}/.test(s));
  const rank = (s: string) => Number(action.test(s)) * 2 + Number(evidence.test(s));
  const prompts = [
    "Which part was yours, and what did a teammate own?",
    "What alternative did you consider and why did you reject it?",
    "What was the hardest failure to reproduce?",
    "What would you change if the scope doubled?",
  ];
  return [...new Set(pool)].sort((a,b) => rank(b)-rank(a)).slice(0,4).map((line,index) => {
    const claim = line.length > 155 ? line.slice(0,152).trim() + "…" : line;
    const follow = evidence.test(line) ? "How did you verify the numbers and choose a baseline?"
      : /\b(sql|database|data|dashboard|excel)\b/i.test(line) ? "How did you check for missing or duplicate data?"
      : /\b(client|team|customer)\b/i.test(line) ? "Which piece of feedback changed your approach?"
      : "What did you observe that told you it worked?";
    return "“" + claim + "”\n" + prompts[index] + "\nFollow-up — " + follow;
  });
}

export const roles = {
  "Software engineer": ["Describe a bug you tracked down. Where did you start?", "How would you test a fix for an intermittent failure?"],
  "Data analyst": ["Describe a misleading metric you investigated.", "Two dashboards disagree. What do you check first?"],
  "Customer support": ["Tell me about a difficult customer conversation.", "How would you handle a second complaint about the same problem?"],
  "Fresher": ["Walk me through a project from your studies.", "How would you learn a tool you need for a deadline next week?"],
  "Product manager": ["Tell me about a feature you decided to postpone.", "How would you tell whether a launch helped returning users?"],
};
export function feedback(answer: string) {
  const tips = [];
  if (!/\b(i|my|mine)\b/i.test(answer)) tips.push("Name one decision you personally owned.");
  if (!/\b(because|so that|instead|since|to avoid|to prevent|rather|chose|reason)\b/i.test(answer)) tips.push("Explain why you chose that step.");
  if (!evidence.test(answer) && !/\b(verified|checked|confirmed|observed|result|tested|repeat tests|passed|stopped|resolved|measured)\b/i.test(answer)) tips.push("Give an observable result or explain how you checked your work.");
  if (words(answer).length > 165) tips.push("Try trimming the background and keeping the decision and result.");
  return tips;
}
export function followUp(first: string) {
  const [term] = first.match(/\b(SQL|Excel|Python|JavaScript|React|Java|API|database|dashboard|customer|client|teammate|project|bug|feature)\b/i) || [];
  const lead = term ? "You mentioned “" + term + "”. " : "";
  if (!/\b(i|my)\b/i.test(first)) return lead + "What did you personally do next?";
  return lead + (evidence.test(first) ? "How did you check those numbers?" : "How did you know your approach worked?");
}
export function buildStory(parts: string[]) {
  const story = parts.map(s => s.trim()).filter(Boolean).map(s => /[.!?…।]$/.test(s) ? s : s + ".").join(" ");
  const count = words(story).length;
  return { story, count, seconds: Math.ceil(count * 60 / 130) };
}
