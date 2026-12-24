/**
 * The answer settings the user picks (tone, English level, format, length), written out as concrete rules.
 *
 * The prompt used to say only "Match english_level and answer_tone" next to the raw values, and the model
 * mostly ignored them: talking points came back as one paragraph, Simple English kept the jargon, and
 * Casual read like Professional. Spelled-out rules for the chosen value are followed reliably.
 */

const TONE: Record<string, string> = {
  professional: "Tone: professional. Confident, polite and precise, like a well-prepared candidate: complete sentences, exact wording, no slang or jokes.",
  friendly: "Tone: friendly. Explain it as you would to a colleague. Use natural contractions and everyday phrasing. Keep it warm and respectful.",
  casual: "Tone: casual. Use relaxed everyday words, contractions and plain verbs. Stay accurate and polite without forced fillers.",
};

const ENGLISH: Record<string, string> = {
  simple: "English: simple. Use short sentences and familiar words. Avoid jargon; when a technical term is needed, keep its name and explain it in plain words.",
  everyday: "English: everyday. Clear, natural spoken English with common words; use technical terms where they are the right words.",
  advanced: "English: advanced. Precise, fluent vocabulary and exact technical terminology with varied sentence structure, still easy to say aloud.",
};

const FORMAT: Record<string, string> = {
  natural: "Format: natural speech. Use short spoken paragraphs. Skip headings, bullets and numbered lists unless explicitly requested.",
  talking_points: 'Format: talking points. Put each useful spoken idea on its own line and begin it with "- ". No filler points or headings.',
  structured: "Format: step by step. Number actual actions in order, each on a new line. For an introduction or story, use a natural sequence without numbered labels unless requested.",
};

const LENGTH: Record<string, string> = {
  concise: "Length: aim for one or two short sentences. Add a reason only if needed for clarity.",
  balanced: "Length: two to five sentences usually suffice. One sentence can be a complete answer. Go longer for a story or a question with several parts.",
  detailed: "Length: explain the mechanism and why it matters. Include a meaningful trade-off or when you would choose differently. Stop once the question is covered.",
};

function rule(table: Record<string, string>, value: unknown): string | null {
  return typeof value === "string" && Object.hasOwn(table, value) ? table[value] : null;
}

/** The style section of the system instruction. The same settings always give the same text. */
export function answerStyleRules(preferences: Record<string, unknown>, useLayout = true): string {
  const rules = [
    useLayout ? rule(FORMAT, preferences.response_delivery) ?? FORMAT.natural : null,
    useLayout ? rule(LENGTH, preferences.answer_style) : null,
    rule(TONE, preferences.answer_tone),
    rule(ENGLISH, preferences.english_level),
  ].filter((line): line is string => Boolean(line));
  return rules.length ? `\nANSWER STYLE (defaults for spoken prose only):\n${rules.map(line => `- ${line}`).join("\n")}` : "";
}
