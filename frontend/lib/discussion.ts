export type DiscussionSettings = {
  name: string; aliases: string; number: string; topic: string;
  detection: "assisted" | "direct" | "manual"; shared: boolean; seconds: 10 | 20 | 40;
};

export const defaultDiscussion: DiscussionSettings = {
  name: "", aliases: "", number: "", topic: "", detection: "assisted", shared: false, seconds: 20,
};

export function discussionSettings(value: unknown): DiscussionSettings {
  const d = (value && typeof value === "object" ? value : {}) as Partial<DiscussionSettings>;
  const short = (s: unknown, max: number) => typeof s === "string" ? s.slice(0, max) : "";
  return {
    name: short(d.name, 70), aliases: short(d.aliases, 160), topic: short(d.topic, 350),
    number: short(d.number, 3).replace(/\D/g, ""), shared: d.shared === true,
    detection: d.detection === "direct" || d.detection === "manual" ? d.detection : "assisted",
    seconds: d.seconds === 10 || d.seconds === 40 ? d.seconds : 20,
  };
}

export const discussionActions = {
  reply: "My turn", open: "Open", build: "Build on it", counter: "Counterpoint",
  example: "Example", new: "New point", ask: "Ask the group", rejoin: "Resume",
  shorter: "Shorter", close: "Summarize",
};
export type DiscussionAction = keyof typeof discussionActions;
export type Cue = "Listening" | "Your turn" | "Open floor" | "Up next" | "Check name" | "Hold" | "Speaking" | "Manual" | "Confirm turn";
export type DiscussionLine = { speaker: "you" | "group" | "room"; text: string };
export type DiscussionView = {
  shared?: boolean;
  cue: Cue; busy: boolean; draft: string; topic: string; detail: string; action?: DiscussionAction;
};
export type DiscussionResult = { answer: string; topic: string };
export type DiscussionReview = {
  shared: boolean; turns: number; seconds: number; missed: number; interruptions: number;
  topic: string; lines: DiscussionLine[];
};
const digits = ["zero","one","two","three","four","five","six","seven","eight","nine","ten","eleven","twelve",
  "thirteen","fourteen","fifteen","sixteen","seventeen","eighteen","nineteen"];
function numberWords(n: number): string {
  if (n < 20) return digits[n];
  if (n >= 100) return String(n);
  return ["","","twenty","thirty","forty","fifty","sixty","seventy","eighty","ninety"][Math.floor(n / 10)] + (n % 10 ? " " + digits[n % 10] : "");
}
const normal = (s: string) => s.normalize("NFKC").toLowerCase().replace(/[’‘]/g, "'").trim();
const escape = (s: string) => s.replace(/[.*+?^$()|[\]\\]/g, "\\$&");
const request = /^(?:(?:please|so|now|then|okay)[ ,]+)*(?:(?:what|how|why|where|when|who|which|any (?:views|thoughts|comments)|your (?:view|take|thoughts|opinion|turn|perspective|response|point)|you think|tell us|give us|let's hear|take it|go ahead|start|share|explain|summari[sz]e|respond|over to you|it's your turn|you're up|go first|speak|please|(?:would|could|do|did|can|will|should|are|have) you|(?:can|could|may) we hear|(?:is|are) (?:it|that|there|this|these|those)|(?:can|should|will|would|do) (?:we|they))\b|నీ|మీ|నువ్వు|మీరు|చెప్ప|ఏమ|ఎలా|మొదలు)/u;

/** Only the latest addressed clause can grant the floor. Names elsewhere are just context. */
export function turnCue(raw: string, d: DiscussionSettings, contributed: boolean): Cue {
  if (d.shared) return "Confirm turn";
  if (d.detection === "manual") return "Manual";
  const text = normal(raw).replace(/^(?:moderator|speaker \d+|[\p{L}\p{M}]+):\s+/u, match =>
    [d.name, ...d.aliases.split(/[,;\n]/)].map(normal).includes(match.split(":")[0]) ? match : "");
  if (/\[(?:overlap|unclear|inaudible|crosstalk)\]/.test(text)) return "Check name";
  if (/(?:\.{2,}|[-—,]|\b(?:if|then|and|but|because|so|that|or))$/.test(text)) return "Listening";
  const names = [d.name, ...d.aliases.split(/[,;\n]/)].map(normal).filter(Boolean).map(escape);
  if (/^\d{1,3}$/.test(d.number)) {
    const n = Number(d.number);
    names.push("(?:candidate|participant|speaker|number|క్యాండిడేట్)\\s*(?:number|no\\.?|#)?\\s*(?:" + d.number + "|" + n + "|" + numberWords(n).replace(' ', '[ -]') + ")");
  }
  if (text.includes("...") && names.some(name => name.length > 2 && text.startsWith(name.slice(0, -1) + "..."))) return "Check name";
  const clause = text.replace(/\bno\.(?=\s*\d)/g, "no").split(/[.!?;\n]+/).filter(part => part.trim()).at(-1)?.trim() || "";
  if (names.length) {
    const target = "(?:" + names.join("|") + ")(?![\\p{L}\\p{M}\\d])";
    const addressed = clause.match(new RegExp("^(?:(?:hi|hey|okay|ok|so|and|now|thanks|well|alright|please|then|over to|let's hear from)[ ,]+)*" + target + "(.*)$", "u"));
    const tail = addressed?.[1].replace(/^[\s,:–—-]+/, "");
    if (tail !== undefined) {
      if (/^(?:(?:you(?:'re| are)?|go|you're up) )?(?:up )?next\b|^after\b|^wait\b/.test(tail)) return "Up next";
      if (/^(?:and|or)\b/.test(tail)) return "Check name";
      if (request.test(tail)) return "Your turn";
    }
    if (new RegExp("^" + target + "$", "u").test(clause) && text.endsWith("?")) return "Check name";
    if (new RegExp("(?:^|[, ]+)(?:over to|let's hear from|your turn|go ahead|what (?:about|do you think)|how about|your thoughts|what's your (?:view|take)|can you (?:start|respond|go next)|నీ అభిప్రాయం ఏంటి)[ ,]+" + target + "$", "u").test(clause)) return "Your turn";
  }
  if (d.detection === "assisted" && /\b(anyone|anybody|everyone|who (?:wants|would|has|can)|any (?:other )?(?:ideas|views|thoughts)|open (?:to|the) floor|floor is open)\b|ఎవరైనా/.test(clause)) {
    if (contributed && /(?:hasn't|haven't|has not|have not|yet to|not yet|new voice|not spoken)/.test(clause)) return "Listening";
    if (/\?$/.test(text) || /^(?:anyone|anybody|who |any |open |ఎవరైనా)/.test(clause) || /(?:jump in|feel free|floor is open)/.test(clause)) return "Open floor";
  }
  return "Listening";
}

export function invitationAction(text: string): DiscussionAction {
  if (/\b(sum up|summari[sz]e|conclude|wrap (?:it |this |things )?up|closing|recap)\b|ముగించ/i.test(text)) return "close";
  if (/\b(start us off|kick (?:it |us )?off|open (?:the |this )?discussion|begin|go first|opening|start (?:the |this )?discussion)\b|మొదలు/i.test(text)) return "open";
  return "reply";
}
