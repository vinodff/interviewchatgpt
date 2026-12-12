"use client";
import { useRef, useState, type ChangeEvent } from "react";
import { Bot, BookOpen, Briefcase, ChevronDown, FolderGit2, Loader2, Map as MapIcon, Phone, Plus, X } from "lucide-react";
import { api, messageOf } from "@/lib/api";
import { ROLES, searchCompanies } from "@/lib/companies";
import { ANSWER_LANGUAGES, looksLikeResume, type DesktopSetup } from "@/lib/desktop-setup";
import { COMPANY_VALUES_LIMIT, companyValuesFor, valuesText } from "@/lib/company-values";
import { repoSummaryLine, type RepoIndex } from "@/lib/repo-index";
import type { Source } from "@/lib/types";
import { DesktopProfiles } from "./desktop-profiles";
import { FieldLabel, Notice, Segmented, StepFooter } from "./desktop-ui";

/** The code repository opened for Repo mode, and how to open, view or close it. */
export type RepoControls = {
  repo: RepoIndex | null;
  /** Reading a folder right now. */
  opening: boolean;
  error: string;
  onOpen: () => void;
  onView: () => void;
  onRemove: () => void;
  onDismissError: () => void;
};

type Props = {
  setup: DesktopSetup;
  sources: Source[];
  onChange: (setup: DesktopSetup) => void;
  onSourceAdded: (source: Source) => void;
  onBack: () => void;
  onNext: () => void;
  /** How many STAR stories are saved, and the editor that manages them. */
  storyCount: number;
  onEditStories: () => void;
  repo: RepoControls;
};

const ACCEPTED_FILES = ".pdf,.docx,.txt,.md";

function AddButton({ label, busy, disabled, onClick }: { label: string; busy: boolean; disabled: boolean; onClick: () => void }) {
  return <button type="button" className="iwd-icon-btn iwd-add" aria-label={label} title={label} onClick={onClick} disabled={disabled}>{busy ? <Loader2 size={13} className="iwd-spin" /> : <Plus size={13} />}</button>;
}
const MAX_UPLOAD_BYTES = 10 * 1024 * 1024;

export function DesktopSetupContext({ setup, sources, onChange, onSourceAdded, onBack, onNext, storyCount, onEditStories, repo }: Props) {
  const ready = sources.filter(source => source.status === "ready");
  const resumes = ready.filter(looksLikeResume);
  const resumeOptions = resumes.length ? resumes : ready;
  const docOptions = ready.filter(source => source.id !== setup.resumeId);
  const [uploading, setUploading] = useState<"resume" | "doc" | null>(null);
  const [uploadError, setUploadError] = useState("");
  const resumeInput = useRef<HTMLInputElement>(null);
  const docInput = useRef<HTMLInputElement>(null);
  const set = (patch: Partial<DesktopSetup>) => onChange({ ...setup, ...patch });

  async function upload(event: ChangeEvent<HTMLInputElement>, target: "resume" | "doc") {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;
    if (file.size > MAX_UPLOAD_BYTES) { setUploadError("That file is over 10 MB. Upload a smaller PDF, DOCX or text file."); return; }
    setUploading(target); setUploadError("");
    try {
      const body = new FormData();
      body.append("file", file);
      const source = await api<Source>("/sources/upload", { method: "POST", body });
      onSourceAdded(source);
      if (target === "resume") set({ resumeId: source.id, docIds: setup.docIds.filter(id => id !== source.id) });
      else set({ docIds: [...new Set([...setup.docIds, source.id])].slice(0, 10) });
    } catch (error) { setUploadError(messageOf(error)); }
    finally { setUploading(null); }
  }

  const companySuggestions = searchCompanies(setup.company, 8);
  const knownValues = companyValuesFor(setup.company);
  const roleSuggestions = ROLES.filter(role => role.toLowerCase().includes(setup.role.toLowerCase())).slice(0, 8);
  const docSummary = setup.docIds.length ? `${setup.docIds.length} document${setup.docIds.length === 1 ? "" : "s"} selected` : "No documents selected";

  return <div className="iwd-body">
    <DesktopProfiles setup={setup} onChange={onChange} />
    <FieldLabel tip="Interview answers sound like a candidate. AI-allowed is for rounds where the company gives you an AI assistant (like Meta’s AI-enabled coding round): answers coach how to prompt it, check its output and explain your reasoning. Meeting answers suggest short replies you can say.">Session type</FieldLabel>
    <Segmented label="Session type" value={setup.sessionType} onChange={sessionType => set({ sessionType })} options={[{ value: "interview", label: "Interview", icon: <Briefcase size={14} aria-hidden="true" /> }, { value: "ai_round", label: "AI-allowed", icon: <Bot size={14} aria-hidden="true" /> }, { value: "meeting", label: "Meeting", icon: <Phone size={14} aria-hidden="true" /> }]} />
    <p className="iwd-lead">{setup.sessionType === "interview" ? "Add the company and position, then pick a resume so answers draw on your own background and experience."
      : setup.sessionType === "ai_round" ? "For rounds where the interviewer lets you use an AI assistant. Answers give a plan, a prompt for your assistant, what to check and tests to run."
      : "Add who you’re meeting and your role, then pick any documents the meeting is about."}</p>

    <div className="iwd-grid">
      <div className="iwd-field">
        <FieldLabel htmlFor="iwd-company" tip="Answers mention the company only when a question is about it.">{setup.sessionType === "meeting" ? "Meeting with" : "Company"}</FieldLabel>
        <input id="iwd-company" list="iwd-company-list" value={setup.company} maxLength={120} placeholder="e.g. Google" onChange={event => set({ company: event.target.value })} />
        <datalist id="iwd-company-list">{companySuggestions.map(company => <option key={company.name} value={company.name} />)}</datalist>
      </div>
      <div className="iwd-field">
        <FieldLabel htmlFor="iwd-role" tip="Your target role sets the vocabulary and depth of answers.">{setup.sessionType === "meeting" ? "Your role" : "Position"}</FieldLabel>
        <input id="iwd-role" list="iwd-role-list" value={setup.role} maxLength={120} placeholder="e.g. Software Engineer" onChange={event => set({ role: event.target.value })} />
        <datalist id="iwd-role-list">{roleSuggestions.map(role => <option key={role} value={role} />)}</datalist>
      </div>
      <div className="iwd-field">
        <FieldLabel htmlFor="iwd-language" tip="The language answers are written in. Choose what speech recognition listens for in the next step.">Answer language</FieldLabel>
        <div className="iwd-select"><select id="iwd-language" value={setup.language} onChange={event => set({ language: event.target.value })}>{ANSWER_LANGUAGES.map(language => <option key={language}>{language}</option>)}</select><ChevronDown size={14} aria-hidden="true" /></div>
      </div>
      <div className="iwd-field">
        <FieldLabel htmlFor="iwd-model" tip="Fast starts answering soonest. Smart thinks a little longer for tricky questions.">AI model</FieldLabel>
        <div className="iwd-select"><select id="iwd-model" value={setup.model} onChange={event => set({ model: event.target.value === "smart" ? "smart" : "fast" })}><option value="fast">Fast · quickest answers</option><option value="smart">Smart · deeper reasoning</option></select><ChevronDown size={14} aria-hidden="true" /></div>
      </div>
      <div className="iwd-field">
        <FieldLabel htmlFor="iwd-resume" tip="Answers about your experience use only this resume. Without one, answers stay technical." action={<AddButton label="Upload a resume" busy={uploading === "resume"} disabled={uploading !== null} onClick={() => resumeInput.current?.click()} />}>Select resume</FieldLabel>
        <div className="iwd-select"><select id="iwd-resume" value={setup.resumeId || ""} onChange={event => set({ resumeId: event.target.value || null, docIds: setup.docIds.filter(id => id !== event.target.value) })}>
          <option value="">No resume selected</option>
          {resumeOptions.map(source => <option key={source.id} value={source.id}>{source.name}</option>)}
        </select><ChevronDown size={14} aria-hidden="true" /></div>
        <input ref={resumeInput} type="file" accept={ACCEPTED_FILES} className="iwd-hidden" onChange={event => { void upload(event, "resume"); }} />
      </div>
      <div className="iwd-field">
        <FieldLabel tip="Job descriptions, project notes or anything answers should draw on." action={<AddButton label="Upload a reference document" busy={uploading === "doc"} disabled={uploading !== null} onClick={() => docInput.current?.click()} />}>Reference docs</FieldLabel>
        <details className="iwd-multiselect">
          <summary><span>{docSummary}</span><ChevronDown size={14} aria-hidden="true" /></summary>
          <div className="iwd-multiselect-list">
            {docOptions.length ? docOptions.map(source => <label key={source.id}><input type="checkbox" checked={setup.docIds.includes(source.id)} onChange={event => set({ docIds: event.target.checked ? [...setup.docIds, source.id].slice(0, 10) : setup.docIds.filter(id => id !== source.id) })} /><span>{source.name}</span></label>)
              : <p className="iwd-muted">No documents yet. Use + to upload one.</p>}
          </div>
        </details>
        <input ref={docInput} type="file" accept={ACCEPTED_FILES} className="iwd-hidden" onChange={event => { void upload(event, "doc"); }} />
      </div>
    </div>
    {setup.sessionType !== "meeting" && <div className="iwd-field">
      <FieldLabel htmlFor="iwd-values" tip="The company's values or leadership principles. Behavioral answers name the value a story shows. Use the button for a company we know, or paste their published values."
        action={knownValues && setup.companyValues !== valuesText(knownValues) ? <button type="button" className="iwd-link iwd-small-text" onClick={() => set({ companyValues: valuesText(knownValues) })}>Use {knownValues.label}</button> : undefined}>Company values (optional)</FieldLabel>
      <textarea id="iwd-values" rows={2} maxLength={COMPANY_VALUES_LIMIT} value={setup.companyValues} placeholder={knownValues ? `e.g. ${knownValues.values.slice(0, 3).join(", ")}…` : "e.g. Customer obsession, ownership, bias for action"} onChange={event => set({ companyValues: event.target.value.replace(/[\r\n]+/g, " ").slice(0, COMPANY_VALUES_LIMIT) })} />
      {knownValues && <span className="iwd-hint">{knownValues.label} as published on {new URL(knownValues.source).hostname.replace(/^www\./, "")}.</span>}
    </div>}
    <div className="iwd-extra-row">
      <BookOpen size={15} aria-hidden="true" />
      <span><strong>STAR stories</strong><small>{storyCount ? `${storyCount} saved · used for behavioral questions` : "Write your real stories once; behavioral answers use them"}</small></span>
      <button type="button" className="iwd-btn iwd-btn-ghost iwd-small" onClick={onEditStories}>{storyCount ? "Edit" : "Add"}</button>
    </div>
    <div className="iwd-extra-row">
      <FolderGit2 size={15} aria-hidden="true" />
      <span><strong>Code repository</strong><small>{repo.repo ? repoSummaryLine(repo.repo) : "Open a take-home or project folder: answers cite its files"}</small></span>
      {repo.repo ? <>
        <button type="button" className="iwd-icon-btn" aria-label="View the repository map" title="Repository map" onClick={repo.onView}><MapIcon size={14} /></button>
        <button type="button" className="iwd-icon-btn" aria-label="Close the repository" title="Close the repository" onClick={repo.onRemove}><X size={14} /></button>
      </> : <button type="button" className="iwd-btn iwd-btn-ghost iwd-small" onClick={repo.onOpen} disabled={repo.opening}>{repo.opening && <Loader2 size={13} className="iwd-spin" aria-hidden="true" />}{repo.opening ? "Reading…" : "Open folder"}</button>}
    </div>
    {repo.error && <Notice tone="error" onDismiss={repo.onDismissError}>{repo.error}</Notice>}
    {uploadError && <Notice tone="error" onDismiss={() => setUploadError("")}>{uploadError}</Notice>}
    <StepFooter onBack={onBack} primary={onNext} primaryLabel={setup.resumeId || setup.docIds.length || storyCount || repo.repo ? "Continue" : "Continue without resume"} disabled={uploading !== null || repo.opening} />
  </div>;
}
