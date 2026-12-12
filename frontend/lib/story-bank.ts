import { classifyQuestion } from "./question-kind";
import type { Evidence } from "./types";

/**
 * The user's own STAR stories, written once and kept on this device. For a behavioral question the best
 * matches are sent as evidence, so answers tell the user's real stories instead of inventing one.
 */
export type Story = { id: string; title: string; situation: string; task: string; action: string; result: string; tags: string[] };
export type StoryField = "title" | "situation" | "task" | "action" | "result";

export const STORIES_STORAGE_KEY = "iw.desktop.stories.v1";
export const MAX_STORIES = 20;
export const STORY_LIMITS: Record<StoryField, number> = { title: 80, situation: 500, task: 400, action: 800, result: 400 };
const MAX_TAGS = 8;
const TAG_LIMIT = 30;
const STOP_WORDS = new Set("the and for you your with that this have what when tell about time from was were how did does give describe example would could should into our their them they then than had has are can any one more most some been being also just very really".split(" "));

const clean = (value: unknown, limit: number) => typeof value === "string" ? value.replace(/[\u0000-\u0008\u000b-\u001f\u007f]/g, " ").trim().slice(0, limit) : "";

export function emptyStory(id = newStoryId()): Story {
  return { id, title: "", situation: "", task: "", action: "", result: "", tags: [] };
}

export function newStoryId(): string {
  return `s${Date.now().toString(36)}${Math.random().toString(36).slice(2, 7)}`;
}

/** Comma-, semicolon- or newline-separated tags, lower-cased, unique. */
export function parseTags(value: string): string[] {
  return [...new Set(value.split(/[,;\n]/).map(tag => clean(tag, TAG_LIMIT).toLowerCase()).filter(Boolean))].slice(0, MAX_TAGS);
}

/** Keep only well-formed fields. A story needs a title and at least one of its parts. */
export function sanitizeStory(value: unknown): Story | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  const raw = value as Record<string, unknown>;
  const id = typeof raw.id === "string" && /^[\w-]{1,40}$/.test(raw.id) ? raw.id : newStoryId();
  const story: Story = {
    id,
    title: clean(raw.title, STORY_LIMITS.title),
    situation: clean(raw.situation, STORY_LIMITS.situation),
    task: clean(raw.task, STORY_LIMITS.task),
    action: clean(raw.action, STORY_LIMITS.action),
    result: clean(raw.result, STORY_LIMITS.result),
    tags: Array.isArray(raw.tags) ? parseTags(raw.tags.filter((tag): tag is string => typeof tag === "string").join(",")) : [],
  };
  return story.title && (story.situation || story.task || story.action || story.result) ? story : null;
}

export function readStories(stored: string | null): Story[] {
  try {
    const parsed: unknown = stored ? JSON.parse(stored) : [];
    if (!Array.isArray(parsed)) return [];
    const seen = new Set<string>();
    return parsed.map(sanitizeStory).filter((story): story is Story => {
      if (!story || seen.has(story.id)) return false;
      seen.add(story.id);
      return true;
    }).slice(0, MAX_STORIES);
  } catch { return []; }
}

/** Insert or replace a story by id; the newest edit goes first. */
export function upsertStory(stories: Story[], story: Story): Story[] {
  const valid = sanitizeStory(story);
  if (!valid) return stories;
  return [valid, ...stories.filter(item => item.id !== valid.id)].slice(0, MAX_STORIES);
}

export function removeStory(stories: Story[], id: string): Story[] {
  return stories.filter(story => story.id !== id);
}

/** The text the answer model sees. */
export function storyText(story: Story): string {
  return [
    story.situation && `Situation: ${story.situation}`,
    story.task && `Task: ${story.task}`,
    story.action && `Action: ${story.action}`,
    story.result && `Result: ${story.result}`,
  ].filter(Boolean).join("\n");
}

function words(text: string): Set<string> {
  return new Set(text.toLowerCase().split(/[^a-z0-9+#]+/).filter(word => word.length > 2 && !STOP_WORDS.has(word)).map(word => word.replace(/(?:ing|ed|es|s)$/, "")));
}

function score(story: Story, asked: Set<string>): number {
  let total = 0;
  for (const tag of story.tags) for (const word of words(tag)) if (asked.has(word)) total += 3;
  for (const word of words(story.title)) if (asked.has(word)) total += 2;
  for (const word of words(storyText(story))) if (asked.has(word)) total += 1;
  return total;
}

/**
 * Stories to send as evidence for this question. A behavioral question always gets the best matches
 * (any real story beats an invented one); other questions only get a story that clearly matches.
 */
export function storyEvidence(stories: Story[], question: string, limit = 2): Evidence[] {
  if (!stories.length || !question.trim()) return [];
  const behavioral = classifyQuestion(question) === "behavioral";
  const asked = words(question);
  const ranked = stories.map((story, index) => ({ story, index, score: score(story, asked) }))
    .filter(item => behavioral || item.score >= 4)
    .sort((a, b) => b.score - a.score || a.index - b.index)
    .slice(0, limit);
  return ranked.map(({ story, score: points }) => ({
    id: `story_${story.id}`,
    source_id: `story:${story.id}`,
    project_id: null,
    source_name: `Story: ${story.title}`,
    text: storyText(story),
    score: Math.min(1, 0.5 + points / 20),
    locator: story.tags.length ? `STAR story · ${story.tags.join(", ")}` : "STAR story",
    verified_contribution: false,
  }));
}
