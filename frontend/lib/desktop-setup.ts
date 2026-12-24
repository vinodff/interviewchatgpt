import { defaultDiscussion, discussionSettings, type DiscussionSettings } from "./discussion";
import type { Preferences, Source } from "./types";
import { cleanValues } from "./company-values";
import { SPEECH_LANGUAGE_OPTIONS, type SpeechLanguage } from "./streaming-speech-config";

/** Everything chosen in the desktop setup steps before a session goes live. */
export type DesktopSetup = {
  /** "mcq": a screenshot-only test session: no audio, no timer, one minute per screenshot. */
  sessionType: SessionType;
  discussion: DiscussionSettings;
  company: string;
  role: string;
  language: string;
  /** How long the model thinks before answering (see AnswerModel). */
  answerModel: AnswerModel;
  /** null = continue without a resume. */
  resumeId: string | null;
  docIds: string[];
  humanize: boolean;
  glance: boolean;
  autoAnswer: boolean;
  /** Global keyboard shortcuts while live (Ctrl+G for Glance always works). */
  shortcuts: boolean;
  customInstructions: string;
  /** "" = the system default microphone. */
  microphoneId: string;
  /** How answers are laid out: spoken sentences, talking points or numbered steps. */
  delivery: AnswerDelivery;
  /** Answer length. */
  length: AnswerLength;
  /** Coding questions: a hint, the approach, or full code. */
  codingHelp: CodingHelp;
  /** Language for code when the question names none ("auto": the one on screen, else Python). */
  codingLanguage: CodingLanguage;
  /** The company's values or principles, tied into behavioral answers. */
  companyValues: string;
  /** Meeting only: the user's own words on what the meeting is about, their offer and the outcome they want. */
  meetingGoal: string;
  /** Languages speech recognition listens for (English, or English mixed with one Indian language). */
  speechLanguage: SpeechLanguage;
  /** Keep this session's answers in Past Sessions. Off: nothing is saved, and the title stays generic. */
  saveSessions: boolean;
};

/**
 * Auto (the default) answers at once and thinks first for code, debugging and system design questions; a
 * screenshot of a bug or a hard problem gets Think mode. Fast always answers soonest; Smart always thinks a little.
 */
export type AnswerModel = "auto" | "fast" | "smart";
export const ANSWER_MODELS: readonly AnswerModel[] = ["auto", "fast", "smart"];

export type SessionType = "interview" | "meeting" | "mcq" | "group_discussion";
export const SESSION_TYPES: readonly SessionType[] = ["interview", "meeting", "mcq", "group_discussion"];
/** What one screenshot of an MCQ session uses. */
export const MCQ_SECONDS_PER_SCREENSHOT = 60;

/** An MCQ session reads the screen only: no microphone, system audio, speech or timer. */
export function isScreenOnly(setup: Pick<DesktopSetup, "sessionType">): boolean {
  return setup.sessionType === "mcq";
}

export type AnswerDelivery = "natural" | "talking_points" | "structured";
export type AnswerLength = "concise" | "balanced" | "detailed";
export type CodingHelp = "hint" | "approach" | "full";
export const CODING_LANGUAGES = ["auto", "Python", "Java", "C++", "JavaScript", "TypeScript", "Go", "C#", "Kotlin", "SQL"] as const;
export type CodingLanguage = typeof CODING_LANGUAGES[number];
export const DELIVERY_OPTIONS: ReadonlyArray<{ value: AnswerDelivery; label: string }> = [
  { value: "talking_points", label: "Talking points" }, { value: "natural", label: "Natural" }, { value: "structured", label: "Steps" },
];
export const LENGTH_OPTIONS: ReadonlyArray<{ value: AnswerLength; label: string }> = [
  { value: "concise", label: "Short" }, { value: "balanced", label: "Medium" }, { value: "detailed", label: "Detailed" },
];
export const CODING_HELP_OPTIONS: ReadonlyArray<{ value: CodingHelp; label: string }> = [
  { value: "full", label: "Full code" }, { value: "approach", label: "Approach" }, { value: "hint", label: "Hints" },
];
/** Extra knowledge for a session beyond uploaded files: the user's STAR stories and an opened code repository. */
export type SessionExtras = { stories?: number; repo?: boolean };

export const SETUP_STORAGE_KEY = "iw.desktop.setup.v1";
export const CUSTOM_INSTRUCTIONS_LIMIT = 2000;
export const MEETING_GOAL_LIMIT = 1000;
const TEXT_LIMIT = 120;
const MAX_DOCS = 10;
/** Answer languages. Speech recognition itself is tuned for English. */
export const ANSWER_LANGUAGES = ["English", "Hindi", "Telugu", "Tamil", "Kannada", "Malayalam", "Marathi", "Bengali", "Gujarati", "Spanish", "French", "German", "Portuguese", "Japanese"] as const;

export const DEFAULT_SETUP: DesktopSetup = {
  sessionType: "interview", discussion: defaultDiscussion, company: "", role: "", language: "English", answerModel: "auto",
  resumeId: null, docIds: [], humanize: true, glance: false, autoAnswer: true, shortcuts: true, customInstructions: "", microphoneId: "",
  delivery: "natural", length: "balanced", codingHelp: "full", codingLanguage: "auto",
  companyValues: "", meetingGoal: "", speechLanguage: "en", saveSessions: true,
};

/** Free text that keeps its line breaks (other control characters become spaces). */
const paragraph = (value: unknown, limit: number) => typeof value === "string" ? value.replace(/\r\n?/g, "\n").replace(/[\u0000-\u0009\u000b-\u001f\u007f]/g, " ").trim().slice(0, limit) : "";
const text = (value: unknown, limit = TEXT_LIMIT) => typeof value === "string" ? value.replace(/[\u0000-\u001f\u007f]/g, " ").trim().slice(0, limit) : "";
const id = (value: unknown) => typeof value === "string" && /^[\w-]{1,64}$/.test(value) ? value : null;
const flag = (value: unknown, fallback: boolean) => typeof value === "boolean" ? value : fallback;
const oneOf = <T extends string>(value: unknown, options: ReadonlyArray<{ value: T }> | readonly T[], fallback: T): T => {
  const values = options.map(option => typeof option === "string" ? option : option.value) as readonly string[];
  return typeof value === "string" && values.includes(value) ? value as T : fallback;
};

/** Parse a stored setup, keeping only valid fields. Profile preferences fill what storage lacks. */
export function readSetup(stored: string | null, preferences: Preferences = {}): DesktopSetup {
  let saved: Record<string, unknown> = {};
  try {
    const parsed: unknown = stored ? JSON.parse(stored) : {};
    if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) saved = parsed as Record<string, unknown>;
  } catch { /* A corrupt entry falls back to defaults. */ }
  const language = text(saved.language ?? preferences.language);
  return {
    discussion: discussionSettings(saved.discussion),
    sessionType: oneOf(saved.sessionType ?? preferences.session_type, SESSION_TYPES, "interview"),
    company: text(saved.company ?? preferences.company),
    role: text(saved.role ?? preferences.role),
    language: (ANSWER_LANGUAGES as readonly string[]).includes(language) ? language : "English",
    // Before Auto, this setting was saved as `model`, with Fast its default: an old Fast becomes Auto, Smart stays.
    answerModel: oneOf(saved.answerModel, ANSWER_MODELS, (saved.model ?? preferences.answer_model) === "smart" ? "smart" : "auto"),
    resumeId: id(saved.resumeId),
    docIds: Array.isArray(saved.docIds) ? [...new Set(saved.docIds.map(id).filter((value): value is string => value !== null))].slice(0, MAX_DOCS) : [],
    humanize: flag(saved.humanize ?? preferences.humanize, DEFAULT_SETUP.humanize),
    glance: flag(saved.glance, DEFAULT_SETUP.glance),
    autoAnswer: flag(saved.autoAnswer, DEFAULT_SETUP.autoAnswer),
    shortcuts: flag(saved.shortcuts, DEFAULT_SETUP.shortcuts),
    customInstructions: text(saved.customInstructions ?? preferences.custom_instructions, CUSTOM_INSTRUCTIONS_LIMIT),
    microphoneId: typeof saved.microphoneId === "string" && saved.microphoneId.length <= 256 ? saved.microphoneId : "",
    delivery: oneOf(saved.delivery ?? preferences.response_delivery, DELIVERY_OPTIONS, DEFAULT_SETUP.delivery),
    length: oneOf(saved.length ?? preferences.answer_style, LENGTH_OPTIONS, DEFAULT_SETUP.length),
    codingHelp: oneOf(saved.codingHelp ?? preferences.coding_help, CODING_HELP_OPTIONS, DEFAULT_SETUP.codingHelp),
    codingLanguage: oneOf(saved.codingLanguage ?? preferences.coding_language, CODING_LANGUAGES, DEFAULT_SETUP.codingLanguage),
    companyValues: cleanValues(saved.companyValues ?? preferences.company_values),
    meetingGoal: paragraph(saved.meetingGoal, MEETING_GOAL_LIMIT),
    speechLanguage: oneOf(saved.speechLanguage, SPEECH_LANGUAGE_OPTIONS, DEFAULT_SETUP.speechLanguage),
    saveSessions: flag(saved.saveSessions, DEFAULT_SETUP.saveSessions),
  };
}

/** Drop selections whose sources were deleted or are not ready. */
export function withAvailableSources(setup: DesktopSetup, sources: Source[]): DesktopSetup {
  const ready = new Set(sources.filter(source => source.status === "ready").map(source => source.id));
  const resumeId = setup.resumeId && ready.has(setup.resumeId) ? setup.resumeId : null;
  const docIds = setup.docIds.filter(doc => ready.has(doc) && doc !== resumeId);
  return resumeId === setup.resumeId && docIds.length === setup.docIds.length ? setup : { ...setup, resumeId, docIds };
}

/** Sources the answers may cite. An empty list means answers use no uploaded knowledge. */
export function knowledgeSourcesOf(setup: DesktopSetup): string[] {
  // An MCQ test is answered from the screen alone: no resume or documents.
  if (isScreenOnly(setup) || setup.sessionType === "group_discussion") return [];
  return [...new Set([...(setup.resumeId ? [setup.resumeId] : []), ...setup.docIds])];
}

/** The answer-shaping preferences for this session, layered over the saved profile. */
export function setupPreferences(setup: DesktopSetup, base: Preferences = {}, extras: SessionExtras = {}): Preferences {
  const groundedExtras = (extras.stories ?? 0) > 0 || extras.repo === true;
  return {
    ...base,
    session_type: setup.sessionType,
    company: setup.company,
    role: setup.role,
    language: setup.language,
    answer_model: setup.answerModel,
    humanize: setup.humanize,
    custom_instructions: setup.customInstructions,
    response_delivery: setup.delivery,
    answer_style: setup.length,
    coding_help: setup.codingHelp,
    coding_language: setup.codingLanguage === "auto" ? undefined : setup.codingLanguage,
    // Values shape interview answers only; a meeting or a test has none to tie a story to.
    company_values: setup.sessionType === "interview" && cleanValues(setup.companyValues) ? cleanValues(setup.companyValues) : undefined,
    // The meeting's purpose steers every suggestion toward the user's goal.
    meeting_goal: setup.sessionType === "meeting" && paragraph(setup.meetingGoal, MEETING_GOAL_LIMIT) ? paragraph(setup.meetingGoal, MEETING_GOAL_LIMIT) : undefined,
    // Without any uploaded knowledge, stories or repository, personal claims cannot be grounded: keep answers technical.
    ...(knowledgeSourcesOf(setup).length === 0 && !groundedExtras ? { personalization: "technical" as const } : {}),
  };
}

export const SESSION_TYPE_LABELS: Record<SessionType, string> = { interview: "Interview", meeting: "Meeting", mcq: "MCQ test", group_discussion: "Group Discussion" };

/** The saved session's title. A session the user chose not to keep names no company or role. */
export function sessionTitle(setup: DesktopSetup, surface: "desktop" | "web" = "desktop"): string {
  const kind = SESSION_TYPE_LABELS[setup.sessionType];
  if (!setup.saveSessions) return `${kind} (not saved)`;
  const detail = setup.sessionType === "group_discussion" ? setup.discussion.topic.trim() : [setup.company, setup.role].filter(Boolean).join(" · ");
  return detail ? `${kind} · ${detail}` : `${kind} (${surface})`;
}

/**
 * Speech errors are written for the web app, which offers other microphone engines ("Select Enhanced
 * microphone"). The desktop app has one engine, so give advice that works there.
 */
export function desktopMessage(message: string): string {
  return message
    .replace(/,?\s*or select Enhanced microphone\.?/gi, ".")
    .replace(/\s*Select Enhanced microphone and restart\.?/gi, " Check your internet connection, then start the session again.")
    .trim();
}

/** A resume is any ready source whose name or type looks like one; the rest are reference docs. */
export function looksLikeResume(source: Source): boolean {
  return /\b(resume|résumé|cv|curriculum)\b/i.test(source.name);
}
