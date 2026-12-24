"use client";
import { useState } from "react";
import { ArrowLeft, ChevronRight, Plus, Trash2 } from "lucide-react";
import { MAX_STORIES, STORY_LIMITS, emptyStory, parseTags, removeStory, sanitizeStory, upsertStory, type Story, type StoryField } from "@/lib/story-bank";
import { FieldLabel, Notice } from "./desktop-ui";

type Props = { stories: Story[]; onChange: (stories: Story[]) => void; onDone: () => void };

const PARTS: ReadonlyArray<{ field: Exclude<StoryField, "title">; label: string; placeholder: string; rows: number }> = [
  { field: "situation", label: "Situation", placeholder: "Where and when: the team, the product, what was going on.", rows: 2 },
  { field: "task", label: "Task", placeholder: "What you were responsible for, or the goal.", rows: 2 },
  { field: "action", label: "Action", placeholder: "What you did, step by step. Use “I”, not “we”.", rows: 3 },
  { field: "result", label: "Result", placeholder: "What changed: a number, a decision, what you learned.", rows: 2 },
];

/** The STAR story bank: real stories the user writes once, matched to behavioral questions while live. */
export function DesktopSetupStories({ stories, onChange, onDone }: Props) {
  const [draft, setDraft] = useState<Story | null>(null);
  const [tags, setTags] = useState("");
  const [error, setError] = useState("");
  const editing = draft !== null && stories.some(story => story.id === draft.id);

  function open(story: Story | null) {
    const next = story ?? emptyStory();
    setDraft(next); setTags(next.tags.join(", ")); setError("");
  }
  function save() {
    if (!draft) return;
    const story = sanitizeStory({ ...draft, tags: parseTags(tags) });
    if (!story) { setError("Give the story a title and fill in at least one part."); return; }
    onChange(upsertStory(stories, story));
    setDraft(null);
  }
  function remove() {
    if (!draft) return;
    onChange(removeStory(stories, draft.id));
    setDraft(null);
  }

  if (draft) return <div className="iwd-body">
    <button type="button" className="iwd-btn iwd-btn-ghost iwd-small" onClick={() => setDraft(null)}><ArrowLeft size={14} aria-hidden="true" /> All stories</button>
    <div className="iwd-field">
      <FieldLabel htmlFor="iwd-story-title" tip="A short name you'll recognise, like “Checkout outage fix”.">Title</FieldLabel>
      <input id="iwd-story-title" value={draft.title} maxLength={STORY_LIMITS.title} placeholder="e.g. Fixed the checkout outage" onChange={event => setDraft({ ...draft, title: event.target.value })} />
    </div>
    {PARTS.map(part => <div className="iwd-field" key={part.field}>
      <FieldLabel htmlFor={`iwd-story-${part.field}`}>{part.label}</FieldLabel>
      <textarea id={`iwd-story-${part.field}`} rows={part.rows} maxLength={STORY_LIMITS[part.field]} value={draft[part.field]} placeholder={part.placeholder} onChange={event => setDraft({ ...draft, [part.field]: event.target.value })} />
    </div>)}
    <div className="iwd-field">
      <FieldLabel htmlFor="iwd-story-tags" tip="Words a question might use: leadership, conflict, deadline, failure, ownership, teamwork.">Tags</FieldLabel>
      <input id="iwd-story-tags" value={tags} maxLength={240} placeholder="e.g. ownership, deadline, debugging" onChange={event => setTags(event.target.value)} />
    </div>
    {error && <Notice tone="error" onDismiss={() => setError("")}>{error}</Notice>}
    <div className="iwd-footer">
      {editing && <button type="button" className="iwd-btn iwd-btn-ghost" onClick={remove}><Trash2 size={14} aria-hidden="true" /> Delete</button>}
      <button type="button" className="iwd-btn iwd-btn-primary" onClick={save}>Save story</button>
    </div>
  </div>;

  return <div className="iwd-body">
    <p className="iwd-lead">Write your real stories once, in STAR form. For a behavioral question, the best match is used, and answers only use what you wrote. Stories are stored on this device.</p>
    {stories.length ? <ul className="iwd-session-list">{stories.map(story => <li key={story.id}>
      <button type="button" onClick={() => open(story)}>
        <span><strong>{story.title}</strong><small>{story.tags.length ? story.tags.join(" · ") : "No tags"}</small></span>
        <ChevronRight size={15} aria-hidden="true" />
      </button>
    </li>)}</ul> : <p className="iwd-muted">No stories yet. Good ones to start with: a hard bug you fixed, a conflict you resolved, a deadline you met, a failure and what you learned.</p>}
    <div className="iwd-footer">
      <button type="button" className="iwd-btn iwd-btn-ghost" onClick={() => open(null)} disabled={stories.length >= MAX_STORIES}><Plus size={14} aria-hidden="true" /> Add a story</button>
      <button type="button" className="iwd-btn iwd-btn-primary" onClick={onDone}>Done</button>
    </div>
  </div>;
}
