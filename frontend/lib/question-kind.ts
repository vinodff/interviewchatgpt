/**
 * What kind of interview question was asked, so the answer takes the right shape (a STAR story, a design
 * outline, code) and the answer card can label it. A fast local guess from the wording: the answer model
 * still decides whether speech is a question at all.
 */
export type QuestionKind = "behavioral" | "coding" | "system_design" | "concept" | "general";

export const QUESTION_KIND_LABELS: Record<QuestionKind, string> = {
  behavioral: "Behavioral",
  coding: "Coding",
  system_design: "System design",
  concept: "Concept",
  general: "",
};

const SYSTEM_DESIGN = /\b(?:system design|high[- ]level design|low[- ]level design|design (?:a|an|the|our) (?:[a-z-]+ ){0,3}(?:system|service|platform|api|backend|architecture|url shortener|rate limiter|chat app|news feed|feed|cache|notification|payment|booking|parking lot|file storage|search engine|recommendation|messaging|e-?commerce|marketplace|leaderboard|scheduler)|how would you (?:design|architect|scale)|scale (?:this|it|the system|your design) to|(?:millions|billions) of (?:users|requests)|design (?:twitter|instagram|whatsapp|uber|netflix|youtube|tinyurl|dropbox|google drive|swiggy|zomato|ola|paytm|flipkart|bookmyshow))\b/i;

const BEHAVIORAL = /\b(?:tell me about (?:a time|yourself|a situation|an occasion|a project you|a challenge|a conflict|a failure|a mistake)|describe (?:a time|a situation|an occasion|a challenge|a conflict)|give (?:me )?an example of (?:a time|when)|walk me through (?:your|a) (?:background|resume|career)|(?:greatest|biggest) (?:strength|weakness|achievement|accomplishment|challenge|failure|mistake)|strengths? and weaknesses|what are your (?:greatest |biggest |key )?(?:strengths|weaknesses)|introduce yourself|why should we hire you|why do you want (?:to work|this job|to join)|why are you (?:leaving|looking)|why did you leave|where do you see yourself|how do you (?:handle|deal with|manage|prioriti[sz]e|resolve)|have you ever (?:had|faced|dealt|disagreed|failed|made|led)|a time (?:when|you)|conflict with|disagree(?:d|ment)? with|difficult (?:coworker|colleague|teammate|manager|stakeholder|customer|situation|decision)|proud of)\b/i;

const CODING = /\b(?:write (?:a |the |some )?(?:code|function|method|class|program|script|query|sql)|implement (?:a|an|the|this)|code (?:for|to|a|an|this)|solve (?:this|the) (?:problem|question)|time and space complexity|reverse (?:a |the )?(?:string|array|list|linked list|number|words)|(?:find|count|remove|detect) (?:the |all |a )?(?:duplicates?|cycle|missing number|longest|shortest|kth|palindrome|anagrams?|pairs?)|two sum|three sum|binary search (?:on|in|for)|sliding window|dynamic programming (?:solution|approach)|debug this|fix (?:this|the) (?:code|bug))\b/i;

const CONCEPT = /^(?:so |and |okay |ok |now )*(?:what (?:is|are|does|do)|what's|explain|define|difference between|how does|how do (?:a|an|the)|why (?:is|do|does|would we)|when (?:would|should) you use|compare)\b|\b(?:means|meaning|definition|vs\.?|versus|difference between)\b/i;

/** Classify the latest request. System design and behavioral cues win over coding words inside them. */
export function classifyQuestion(text: string): QuestionKind {
  const question = text.replace(/\s+/g, " ").trim().slice(-600);
  if (!question) return "general";
  // One-tap follow-ups ("Follow-up rewrite — shorter: …") quote the earlier question and carry their own
  // shape. The code ones still count as code, so they get the code length and rules.
  if (/^follow-up\b/i.test(question)) return /^follow-up\s*[—–-]\s*(?:full code|test cases|optimi[sz]e|explain the code)\b/i.test(question) ? "coding" : "general";
  if (SYSTEM_DESIGN.test(question)) return "system_design";
  if (BEHAVIORAL.test(question)) return "behavioral";
  if (CODING.test(question)) return "coding";
  if (CONCEPT.test(question)) return "concept";
  return "general";
}

const BEHAVIORAL_RULE = "QUESTION TYPE: behavioral. Shape the answer as a STAR story: Situation, Task, Action, Result, ending with a concrete outcome. With talking-points or step format, give each part its own line starting with its label (\"Situation:\", \"Task:\", \"Action:\", \"Result:\"); with natural format, tell it as four short spoken parts in that order without labels. Take every fact from supplied evidence only: the resume, project notes, or the user's own STAR stories (their source_name starts with \"Story:\"). Never invent employers, projects, numbers or events. When no evidence fits, give the same structure with short bracketed placeholders the candidate fills in, such as [the project you led].";

/**
 * Introductions and "why" questions are behavioral but not stories: STAR labels make them sound scripted
 * ("Situation: I'm a final-year student"). They get a short pitch built from the resume instead.
 */
const PITCH = /\b(?:tell (?:me|us) (?:a (?:bit|little) )?(?:more )?about yourself|introduce yourself|walk (?:me|us) through (?:your|a) (?:background|resume|cv|career|profile|journey)|why should (?:we|i) hire you|why do you want (?:to work|this job|to join)|why (?:are you|you are) (?:interested|a good fit|the right)|where do you see yourself|(?:greatest|biggest) (?:strength|weakness)|strengths? and weaknesses|what are your (?:strengths|weaknesses)|why are you (?:leaving|looking)|why did you leave)\b/i;

const PITCH_RULE = "QUESTION TYPE: introduction or motivation, not a story. Do not use STAR or the labels \"Situation:\", \"Task:\", \"Action:\" or \"Result:\". Speak as the candidate, in the first person. For \"tell me about yourself\" or \"walk me through your resume\": who you are now (degree or role), then two or three highlights with their specifics (project names, what you built, technologies, awards, numbers), then one line on why this role or company. For \"why should we hire you\": two or three reasons, each backed by one specific fact. For strengths, weaknesses, goals or reasons for leaving: a direct answer, then one concrete example. Take every fact from supplied evidence only (resume, project notes, the user's stories). Never invent employers, projects, numbers or events. When no evidence fits, keep the same shape with short bracketed placeholders the candidate fills in, such as [your strongest project].";

/** A behavioral question that asks for an introduction or a reason, not a story about a time. */
export function isPitchQuestion(text: string): boolean {
  return PITCH.test(text.replace(/\s+/g, " ").slice(-600)) && !/\b(?:a time|an? (?:situation|occasion|example))\b/i.test(text);
}

const DESIGN_RULE = "QUESTION TYPE: system design. Give a spoken outline the candidate can follow, not an essay. This shape replaces the format line of ANSWER STYLE; keep its tone, English level and length. Start with one line stating the scope and one assumption. Then short labelled lines: \"Requirements:\" (functional and non-functional), \"Components:\" (the main services and how a request flows), \"Data:\" (storage choice and why), \"Scale:\" (caching, partitioning, queues where they matter), \"Trade-offs:\" (one or two). End with \"Ask:\" and one clarifying question for the interviewer. Use numbers only when stated, or clearly marked as assumptions.";

/** Extra answer-shape rules for a question type (and, for behavioral, story or pitch). Same shape, same text, so provider prompt caching still works. */
export function questionKindRules(kind: QuestionKind, question = ""): string {
  if (kind === "behavioral") return `\n${isPitchQuestion(question) ? PITCH_RULE : BEHAVIORAL_RULE}`;
  if (kind === "system_design") return `\n${DESIGN_RULE}`;
  return "";
}
