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
  const request = text.replace(/\s+/g, " ").trim();
  const question = request.slice(-600);
  if (!question) return "general";
  // One-tap follow-ups ("Follow-up rewrite — shorter: …") quote the earlier question and carry their own
  // shape. The code ones still count as code, so they get the code length and rules.
  if (/^follow-up\b/i.test(request)) return /^follow-up\s*[—–-]\s*(?:full code|test cases|optimi[sz]e|explain the code)\b/i.test(request) ? "coding" : "general";
  if (SYSTEM_DESIGN.test(question)) return "system_design";
  if (isPitchQuestion(question) || BEHAVIORAL.test(question) || EXPERIENCE.test(question)) return "behavioral";
  if (CODING.test(question)) return "coding";
  if (CONCEPT.test(question)) return "concept";
  return "general";
}

const DESIGN_RULE = "State the assumption that matters most. Walk through one request from start to finish. Explain the data choice where it comes up, the first likely bottleneck and one trade-off. Cover reliability and scale where relevant. Mark estimates as assumptions. Ask a question only if the answer would change your design. Keep section names out of the spoken explanation.";
const STORY_RULE = "Tell a STAR story using Situation, Task, Action and Result as a silent outline. Begin with the problem and your responsibility in one sentence. Spend most of the answer on what you did and why, then say what changed. Use I for your actions and we for team outcomes. Never announce the STAR labels.";
const PROJECT = /\b(?:walk (?:me|us) through|explain|describe|tell (?:me|us) about|talk (?:me|us) through)\s+(?:your|this|the|a|an)\s+(?:[\w-]+ ){0,4}(?:project|app|application|codebase)\b|\byour (?:project|contribution|role in)\b/i;
const EXPERIENCE = /\b(?:have you (?:ever )?(?:used|worked (?:with|on)|built|deployed|implemented)|are you (?:familiar|experienced|comfortable) with|do you have experience|your experience (?:with|using|in))\b/i;
const SCENARIO = /\b(?:(?:how|what) (?:would|could) you|suppose|imagine|what if)\b/i;
const STORY_CUE = /\b(?:a time|an? (?:situation|occasion|example)|when (?:you|did you)|a conflict|a challenge|a failure|a mistake)\b/i;
const PITCH = /\b(?:tell (?:me|us) (?:a (?:bit|little) )?(?:more )?about yourself|introduce yourself|walk (?:me|us) through (?:your|a) (?:background|resume|cv|career|profile|journey)|why should (?:we|i) hire you|why (?:do you want (?:this|to (?:work|join|apply))|are you interested in (?:this|our|the role|the position|working|joining|us)|are you a good fit|this (?:role|company|job)|us\b)|where do you see yourself|(?:your|greatest|biggest|key) (?:strengths?|weakness(?:es)?)|strengths? and weaknesses|why are you (?:leaving|looking)|why did you leave)\b/i;

export function isPitchQuestion(text: string): boolean {
  return PITCH.test(text) && !STORY_CUE.test(text);
}

function pitchRule(question: string): string {
  if (/\bstrengths?\b/i.test(question) && /\bweakness(?:es)?\b/i.test(question)) return "Give one strength through a specific habit and one real weakness with what you do differently today.";
  if (/\bweakness(?:es)?\b/i.test(question)) return "Name a real behavior you are working on, its effect if known and one concrete habit you use now. Do not disguise a strength as a weakness or claim the issue is solved.";
  if (/\bstrengths?\b/i.test(question)) return "Show one strength through a specific choice or habit and its effect. Let the example carry the claim. Skip self-ratings.";
  if (/\b(?:hire you|good fit)\b/i.test(question)) return "Connect one requirement of the role to a specific contribution and explain how it prepared you for this work. Skip numbered selling points and comparisons with other applicants.";
  if (/\b(?:why are you (?:leaving|looking)|why did you leave|where do you see yourself)\b/i.test(question)) return "Give the supported reason or goal directly. Explain the next step you want without speculating about employers or making promises.";
  if (/\bwhy\b/i.test(question)) return "Connect one real responsibility or supplied company fact to a genuine interest or next step supported by the candidate's materials. Skip generic praise.";
  return "Start with what you do now. Pick one relevant project, describe something you personally built or changed, and connect it to this role if supported. Aim for a few spoken sentences without listing every technology.";
}

/** Select one shape. Explicit experience and story cues take priority over incidental topic words. */
export function questionKindRules(kind: QuestionKind, question = ""): string {
  if (kind === "coding") return "";
  if (kind === "system_design") return DESIGN_RULE;
  if (isPitchQuestion(question)) return "QUESTION TYPE: introduction or motivation. Do not use STAR. Never invent personal facts. " + pitchRule(question);
  if (!STORY_CUE.test(question)) {
    if (EXPERIENCE.test(question)) return "State only verified experience and its scope. Absence of evidence proves neither yes nor no. Check for an explicit fact about BOTH the requested technology and the setting. If either is missing, the entire answer must be \"[For you] \" plus one short question asking whether the candidate used it in that setting. A different tool, a list of skills or a learning goal cannot establish this experience. Never claim \"I haven’t used it\" unless supplied evidence explicitly says so.";
    if (PROJECT.test(question)) return "Explain who the project helps. Follow one user action through the project. Explain a decision or test and its purpose. Mention personal contributions and outcomes only when supported. For an architecture walkthrough, describe the project without assuming authorship.";
    if (SCENARIO.test(question)) return "Speak conditionally. Say what you would check first, what that observation would tell you and which action you would take for the likely outcomes. Avoid listing tools or claiming a past incident.";
  }
  if (kind === "behavioral") return STORY_RULE + " Never invent an event, motive or result.";
  if (/\b(?:difference|compare|versus|vs\.?|distinguish)\b/i.test(question)) return "Lead with the difference that changes the choice. Put both options in the same situation and explain which you would pick and why.";
  if (kind === "concept") return "Explain the problem this solves in the first sentence. Describe how it works in the relevant language. Mention the main cost or limitation when useful. Skip textbook openings.";
  return "Answer the decision or question first. Resolve missing references from the current task. If missing context changes the answer, ask one narrow clarification and stop.";
}
