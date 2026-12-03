/**
 * The answer settings the user picks (tone, English level, format, length), written out as concrete rules.
 *
 * The prompt used to say only "Match english_level and answer_tone" next to the raw values, and the model
 * mostly ignored them: talking points came back as one paragraph, Simple English kept the jargon, and
 * Casual read like Professional. Spelled-out rules for the chosen value are followed reliably.
 */

const TONE: Record<string, string> = {
  professional: "Tone: professional. Confident, polite and precise, like a well-prepared candidate: complete sentences, exact wording, no slang or jokes.",
  friendly: "Tone: friendly. Warm and approachable, like explaining to a colleague you like: talk to the listener with \"you\", use contractions (it's, you'll, that's) and, where it fits, one light positive touch about why it's useful, in your own words. Respectful, no slang.",
  casual: "Tone: casual. Relaxed peer-to-peer talk: contractions, short everyday phrases (for example \"basically\" or \"pretty much\", used sparingly), and plain verbs instead of formal ones like \"enables\", \"facilitates\" or \"utilizes\". Still accurate and polite.",
};

const ENGLISH: Record<string, string> = {
  simple: "English: simple. Short sentences of about 12 words or fewer, using the most common words. Avoid jargon; when a technical term is needed, keep its name and explain it in plain words.",
  everyday: "English: everyday. Clear, natural spoken English with common words; use technical terms where they are the right words.",
  advanced: "English: advanced. Precise, fluent vocabulary and exact technical terminology with varied sentence structure, still easy to say aloud.",
};

const FORMAT: Record<string, string> = {
  natural: "Format: natural speech. Speak like a candidate explaining the answer in an interview: short conversational sentences, with commas, full stops and an occasional short paragraph break as breathing pauses, not one dense paragraph. Use a light connector such as \"So\" or \"For example\" only when it fits; never force fillers like \"um\", \"uh\" or \"I mean\", repeated ellipses, or stage directions. No bullets, numbered lists or headings.",
  talking_points: "Format: talking points. One short direct sentence, then 3–5 points. Start a new line before every point and begin it with \"- \"; each point is one short sentence the candidate can say. No headings and no numbering.",
  structured: "Format: step by step. One short direct sentence, then 3–5 numbered steps in a logical order. Put a line break before every step (before \"1.\", \"2.\", \"3.\" and so on); never run the steps together in one paragraph. No headings and no bullets.",
};

const LENGTH: Record<string, string> = {
  concise: "Length: 40–65 words, never fewer than 40.",
  balanced: "Length: 100–150 words, never fewer than 100.",
  detailed: "Length: 200–260 words, never fewer than 200. Cover what it is, how it works, a concrete example, when to use it and one common pitfall or comparison.",
};

function rule(table: Record<string, string>, value: unknown): string | null {
  return typeof value === "string" && Object.hasOwn(table, value) ? table[value] : null;
}

/** The style section of the system instruction. The same settings always give the same text. */
export function answerStyleRules(preferences: Record<string, unknown>): string {
  const rules = [
    rule(FORMAT, preferences.response_delivery) ?? FORMAT.natural,
    rule(LENGTH, preferences.answer_style),
    rule(TONE, preferences.answer_tone),
    rule(ENGLISH, preferences.english_level),
  ].filter((line): line is string => Boolean(line));
  return `\nANSWER STYLE (the user's settings; follow every line exactly):\n${rules.map(line => `- ${line}`).join("\n")}\n- Code answers keep the code rules above; these style lines then apply to the sentences after the code.`;
}
