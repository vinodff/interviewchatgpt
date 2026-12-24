import { embeddedRequest, trailingTopicRequest, isCandidateQuestion, isIncompleteSpeech } from "./speech-request";
export { isIncompleteSpeech } from "./speech-request";

/** A deliberate rewrite must reach the model even when the original topic is cached. */
export function requestsRewrite(text: string): boolean {
  return /^(?:(?:okay|ok|and|so|now|please|can you|could you|would you)[, ]+)*(?:again[?!.]*$|(?:repeat|rephrase|reword|simplify|shorten|summarize)\b|(?:explain|say|tell me|show me|go over|what is|what are)\b.{0,180}\b(?:again|more simply|in (?:simple|simpler|plain) (?:words|terms|english)|in another way|differently)\b|make (?:it|this|that|your answer) (?:shorter|simpler|clearer|more detailed)\b)/i.test(text.trim());
}

/** Follow-ups require an existing task; words alone never establish a new task. */
export function isContextFollowUp(text: string): boolean {
  const phrase = text.trim().replace(/^(?:okay[, ]+|ok[, ]+|and\s+|so\s+)/i, "").replace(/^(?:now|instead)[, ]+/i, "");
  return requestsRewrite(phrase) || /^(?:same\b|do\s+(?:it|that|the same)\b|in\s+(?:python|javascript|typescript|java|c\+\+|c#|go|rust)(?=\s|[?!.;,]|$)|without\b|with\b|make\s+(?:it|that)\b|optimi[sz]e\b|rewrite\b|convert\b|(?:what|how) about\s+(?:its|that|this|their|memory|space|time|complexity|performance|edge cases)\b|why[?!.]?$|again[?!.]?$|explain\s+(?:that|this|the\s+(?:code|approach|solution))\b)/i.test(phrase)
    || /\b(?:that|this|earlier|previous|same)\s+(?:code|function|approach|solution|implementation)\b/i.test(text);
}

export type SpeechTiming = { delay_ms: number; allow_interim: boolean; kind: "incomplete" | "request" | "follow_up" | "speech" };
export function speechTiming({ text, final, hasContext, corrections = 0 }: { text: string; final: boolean; hasContext: boolean; corrections?: number }): SpeechTiming {
  const request = trailingTopicRequest(text) || embeddedRequest(text, true) || (isCandidateQuestion(text) ? text : null);
  if (isIncompleteSpeech(request || text)) return { delay_ms: 1900, allow_interim: false, kind: "incomplete" };
  const followUp = hasContext && isContextFollowUp(text);
  if (request || followUp) {
    const stableDelay = final ? /\?\s*$/.test(text) ? 250 : 350 : 450;
    return { delay_ms: stableDelay + (!final && corrections >= 2 ? 150 : 0), allow_interim: true, kind: followUp ? "follow_up" : "request" };
  }
  return { delay_ms: final ? 750 : 950, allow_interim: false, kind: "speech" };
}

/** True when recognized text ends with sentence punctuation, not a trailing ellipsis ("…between..."). */
export function endsSentence(text: string): boolean {
  const trimmed = text.trim();
  return /[?.!]["')\]]*$/.test(trimmed) && !/(?:\.\.|…)["')\]]*$/.test(trimmed);
}
