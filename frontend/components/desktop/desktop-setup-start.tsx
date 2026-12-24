"use client";
import { useRef, useState, type ChangeEvent } from "react";
import { Users, BookOpen, Briefcase, ChevronDown, Clock3, FolderGit2, Keyboard, ListChecks, Loader2, Map as MapIcon, Phone, Plus, X } from "lucide-react";
import { api, messageOf } from "@/lib/api";
import { ROLES, searchCompanies } from "@/lib/companies";
import { COMPANY_VALUES_LIMIT, companyValuesFor, valuesText } from "@/lib/company-values";
import type { DesktopCapabilities } from "@/lib/desktop-bridge";
import { ANSWER_LANGUAGES, ANSWER_MODELS, CODING_LANGUAGES, MEETING_GOAL_LIMIT, isScreenOnly, looksLikeResume, type AnswerModel, type CodingLanguage, type DesktopSetup, type SessionType } from "@/lib/desktop-setup";
import { MAX_SCREEN_PARTS } from "@/lib/screen-parts";
import { shortcutLabel } from "@/lib/desktop-shortcuts";
import { repoSummaryLine, type RepoIndex } from "@/lib/repo-index";
import type { Source } from "@/lib/types";
import { DiscussionSetup } from "./discussion-setup";
import { AudioCheck } from "./desktop-setup-audio";
import { AnswerOptions } from "./desktop-setup-options";
import { DesktopProfiles } from "./desktop-profiles";
import { DesktopShortcutGuide } from "./desktop-shortcuts-help";
import { FieldLabel, Notice, Segmented, StepFooter, ToggleRow } from "./desktop-ui";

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
  capabilities: DesktopCapabilities;
  minutesLeft: number | null;
  isFreePlan: boolean;
  onChange: (setup: DesktopSetup) => void;
  onSourceAdded: (source: Source) => void;
  onBack?: () => void;
  /** Called synchronously from the Start click so capture permissions keep the user's gesture. */
  onActivate: (includeSystemAudio: boolean) => void;
  /** How many STAR stories are saved, and the editor that manages them. */
  storyCount: number;
  onEditStories: () => void;
  repo?: RepoControls;
  web?: { enabled: boolean; micIssue: string; profileKey: string; openReader: () => void };
};

const ACCEPTED_FILES = ".pdf,.docx,.txt,.md";
const MAX_UPLOAD_BYTES = 10 * 1024 * 1024;

const TYPE_OPTIONS: { value: SessionType; label: string; icon: React.ReactNode }[] = [
  { value: "interview", label: "Interview", icon: <Briefcase size={15} aria-hidden="true" /> },
  { value: "meeting", label: "Meeting", icon: <Phone size={15} aria-hidden="true" /> },
  { value: "mcq", label: "MCQ test", icon: <ListChecks size={15} aria-hidden="true" /> },
  { value: "group_discussion", label: "Group Discussion", icon: <Users size={15} aria-hidden="true" /> },
];
const LEAD: Record<SessionType, string> = {
  group_discussion: "Get a private suggestion when you’re called on. You choose what to say.",
  interview: "Answers are written as you, from your resume.",
  meeting: "Suggests what to say next, steering toward your goal.",
  mcq: "Picks the right option from a screenshot. No microphone and no timer.",
};
const START_LABEL: Record<SessionType, string> = { interview: "Start interview", meeting: "Start meeting", mcq: "Start MCQ test", group_discussion: "Start discussion" };
const CONSENT: Record<SessionType, string> = {
  group_discussion: "Everyone in this discussion agrees to AI assistance and the rules allow it.",
  interview: "This interview’s rules allow AI assistance, and everyone in it agrees.",
  meeting: "Everyone in this meeting agrees to AI assistance.",
  mcq: "This test’s rules allow AI assistance.",
};

function AddButton({ label, busy, disabled, onClick }: { label: string; busy: boolean; disabled: boolean; onClick: () => void }) {
  return <button type="button" className="iwd-icon-btn iwd-add" aria-label={label} title={label} onClick={onClick} disabled={disabled}>{busy ? <Loader2 size={13} className="iwd-spin" /> : <Plus size={13} />}</button>;
}

/**
 * The one screen before a session: what kind of session, the two or three things it needs, Start.
 * Everything else (answer style, documents, stories, audio test) waits under "More options".
 */
export function DesktopSetupStart({ setup, sources, capabilities, minutesLeft, isFreePlan, onChange, onSourceAdded, onBack, onActivate, storyCount, onEditStories, repo, web }: Props) {
  const type = setup.sessionType;
  const screenOnly = isScreenOnly(setup);
  const ready = sources.filter(source => source.status === "ready");
  const resumes = ready.filter(looksLikeResume);
  const resumeOptions = resumes.length ? resumes : ready;
  const docOptions = ready.filter(source => source.id !== setup.resumeId);
  const [uploading, setUploading] = useState<"resume" | "doc" | null>(null);
  const [uploadError, setUploadError] = useState("");
  // Asked fresh for every session: the user confirms that this session allows AI assistance.
  const [consent, setConsent] = useState(false);
  const resumeInput = useRef<HTMLInputElement>(null);
  const docInput = useRef<HTMLInputElement>(null);
  const stopAudioTest = useRef<(() => void) | null>(null);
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
  const blocked = (minutesLeft !== null && minutesLeft < 1) || web?.enabled === false;
  const startLabel = web && type === "interview" ? "Start live interview" : START_LABEL[type];
  const minutesText = minutesLeft === null ? "Unlimited minutes on your plan."
    : screenOnly ? `${Math.floor(minutesLeft)} min left · each screenshot uses 1 minute.`
    : `${Math.floor(minutesLeft)} min left${isFreePlan ? " on your free plan" : ""} · the session ends by itself when they run out.`;

  function start() {
    if (!consent || blocked || uploading || (web && screenOnly)) return;
    stopAudioTest.current?.();
    onActivate(capabilities.systemAudio !== "none");
  }

  return <div className="iwd-body iwd-start">
    <Segmented label="Session type" value={type} onChange={sessionType => { setConsent(false); set({ sessionType }); }} options={web ? TYPE_OPTIONS.filter(item => item.value !== "mcq") : TYPE_OPTIONS} />
    <p className="iwd-lead">{web && type === "interview" && !setup.resumeId ? "Choose a resume for personal answers or start with technical questions." : LEAD[type]}</p>

    {type === "interview" && <>
      <div className="iwd-grid">
        <div className="iwd-field">
          <FieldLabel htmlFor="iwd-company">Company</FieldLabel>
          <input id="iwd-company" list="iwd-company-list" value={setup.company} maxLength={120} placeholder={web ? "Optional" : "e.g. Google (optional)"} onChange={event => set({ company: event.target.value })} />
          <datalist id="iwd-company-list">{companySuggestions.map(company => <option key={company.name} value={company.name} />)}</datalist>
        </div>
        <div className="iwd-field">
          <FieldLabel htmlFor="iwd-role">Position</FieldLabel>
          <input id="iwd-role" list="iwd-role-list" value={setup.role} maxLength={120} placeholder="e.g. Software Engineer" onChange={event => set({ role: event.target.value })} />
          <datalist id="iwd-role-list">{roleSuggestions.map(role => <option key={role} value={role} />)}</datalist>
        </div>
      </div>
      <div className="iwd-field">
        <FieldLabel htmlFor="iwd-resume" tip="Questions about you are answered from this resume. Without one, answers stay technical." action={<AddButton label="Upload a resume" busy={uploading === "resume"} disabled={uploading !== null} onClick={() => resumeInput.current?.click()} />}>Resume</FieldLabel>
        <div className="iwd-select"><select id="iwd-resume" value={setup.resumeId || ""} onChange={event => set({ resumeId: event.target.value || null, docIds: setup.docIds.filter(id => id !== event.target.value) })}>
          <option value="">{resumeOptions.length ? "No resume" : "No resume yet: use + to upload one"}</option>
          {resumeOptions.map(source => <option key={source.id} value={source.id}>{source.name}</option>)}
        </select><ChevronDown size={14} aria-hidden="true" /></div>
        <input ref={resumeInput} type="file" accept={ACCEPTED_FILES} className="iwd-hidden" onChange={event => { void upload(event, "resume"); }} />
      </div>
    </>}

    {type === "meeting" && <>
    <div className="iwd-field">
      <FieldLabel htmlFor="iwd-meeting-goal" tip="Who you are, what you offer and the outcome you want. Every suggestion works toward it, from what the other side says.">What’s this meeting about?</FieldLabel>
      <textarea id="iwd-meeting-goal" rows={4} maxLength={MEETING_GOAL_LIMIT} value={setup.meetingGoal}
        placeholder={"e.g. Sales call with a US client about my website design service. Plans start at $499/month.\nGoal: close the deal today."}
        onChange={event => set({ meetingGoal: event.target.value.slice(0, MEETING_GOAL_LIMIT) })} />
    </div>
    <div className="iwd-grid">
      <div className="iwd-field">
        <FieldLabel htmlFor="iwd-company">Meeting with</FieldLabel>
        <input id="iwd-company" value={setup.company} maxLength={120} placeholder={web ? "e.g. Acme" : "e.g. Acme team (optional)"} onChange={event => set({ company: event.target.value })} />
      </div>
      <div className="iwd-field">
        <FieldLabel htmlFor="iwd-role">Your role</FieldLabel>
        <input id="iwd-role" list="iwd-role-list" value={setup.role} maxLength={120} placeholder="e.g. Founder (optional)" onChange={event => set({ role: event.target.value })} />
        <datalist id="iwd-role-list">{roleSuggestions.map(role => <option key={role} value={role} />)}</datalist>
      </div>
    </div>
    </>}

    {type === "mcq" && <ol className="iwd-steps">
      <li>Open your test on screen.</li>
      <li>On a question, press <strong>Analyze</strong> or <kbd>{shortcutLabel("analyze", capabilities.platform)}</kbd>.</li>
      <li>Longer than the screen? Press <kbd>{shortcutLabel("add-screen", capabilities.platform)}</kbd> on each part as you scroll (up to {MAX_SCREEN_PARTS}), then Analyze.</li>
    </ol>}

    {type === "group_discussion" ? <DiscussionSetup web={!!web} setup={setup} onChange={onChange} capabilities={capabilities} stopRef={stopAudioTest} /> : <>
    {!web && <DesktopShortcutGuide platform={capabilities.platform} enabled={setup.shortcuts} screenOnly={screenOnly} onEnable={() => set({ shortcuts: true })} />}

    <details className="iwd-more">
      <summary><span>More options</span><ChevronDown size={14} aria-hidden="true" /></summary>
      <div className="iwd-more-body">
        <div className="iwd-grid">
          <div className="iwd-field">
            <FieldLabel htmlFor="iwd-language" tip="The language answers are written in.">Answer language</FieldLabel>
            <div className="iwd-select"><select id="iwd-language" value={setup.language} onChange={event => set({ language: event.target.value })}>{ANSWER_LANGUAGES.map(language => <option key={language}>{language}</option>)}</select><ChevronDown size={14} aria-hidden="true" /></div>
          </div>
          {screenOnly ? <div className="iwd-field">
            <FieldLabel htmlFor="iwd-coding-language" tip="For a question that asks for code and names no language. Auto uses the language on screen, else Python.">Coding language</FieldLabel>
            <div className="iwd-select"><select id="iwd-coding-language" value={setup.codingLanguage} onChange={event => set({ codingLanguage: (CODING_LANGUAGES as readonly string[]).includes(event.target.value) ? event.target.value as CodingLanguage : "auto" })}>
              {CODING_LANGUAGES.map(language => <option key={language} value={language}>{language === "auto" ? "Auto" : language}</option>)}
            </select><ChevronDown size={14} aria-hidden="true" /></div>
          </div> : <div className="iwd-field">
            <FieldLabel htmlFor="iwd-model" tip="Auto gives quick answers and takes more time for code, bugs and system design. Fast prioritizes speed. Smart prioritizes reasoning.">AI model</FieldLabel>
            <div className="iwd-select"><select id="iwd-model" value={setup.answerModel} onChange={event => set({ answerModel: (ANSWER_MODELS as readonly string[]).includes(event.target.value) ? event.target.value as AnswerModel : "auto" })}>
              <option value="auto">Auto · recommended</option><option value="fast">Fast · quickest answers</option><option value="smart">Smart · deeper reasoning</option>
            </select><ChevronDown size={14} aria-hidden="true" /></div>
          </div>}
        </div>

        {screenOnly ? <ToggleRow checked={setup.shortcuts} onChange={shortcuts => set({ shortcuts })} icon={<Keyboard size={15} />} label="Keyboard shortcuts" tip="Analyze and Add screen from your test without touching the mouse.">
          Every key is in the Keyboard shortcuts list above.
        </ToggleRow> : <>
          <div className="iwd-field">
            <FieldLabel tip="Job descriptions, project notes or anything answers should draw on." action={<AddButton label="Upload a reference document" busy={uploading === "doc"} disabled={uploading !== null} onClick={() => docInput.current?.click()} />}>Reference documents</FieldLabel>
            <details className="iwd-multiselect">
              <summary><span>{docSummary}</span><ChevronDown size={14} aria-hidden="true" /></summary>
              <div className="iwd-multiselect-list">
                {docOptions.length ? docOptions.map(source => <label key={source.id}><input type="checkbox" checked={setup.docIds.includes(source.id)} onChange={event => set({ docIds: event.target.checked ? [...setup.docIds, source.id].slice(0, 10) : setup.docIds.filter(id => id !== source.id) })} /><span>{source.name}</span></label>)
                  : <p className="iwd-muted">No documents yet. Use + to upload one.</p>}
              </div>
            </details>
            <input ref={docInput} type="file" accept={ACCEPTED_FILES} className="iwd-hidden" onChange={event => { void upload(event, "doc"); }} />
          </div>
          {type === "interview" && <>
            <div className="iwd-field">
              <FieldLabel htmlFor="iwd-values" tip="The company's values or leadership principles. Behavioral answers name the value a story shows."
                action={knownValues && setup.companyValues !== valuesText(knownValues) ? <button type="button" className="iwd-link iwd-small-text" onClick={() => set({ companyValues: valuesText(knownValues) })}>Use {knownValues.label}</button> : undefined}>Company values</FieldLabel>
              <textarea id="iwd-values" rows={2} maxLength={COMPANY_VALUES_LIMIT} value={setup.companyValues} placeholder={knownValues ? `e.g. ${knownValues.values.slice(0, 3).join(", ")}…` : "e.g. Customer obsession, ownership, bias for action"} onChange={event => set({ companyValues: event.target.value.replace(/[\r\n]+/g, " ").slice(0, COMPANY_VALUES_LIMIT) })} />
            </div>
            <div className="iwd-extra-row">
              <BookOpen size={15} aria-hidden="true" />
              <span><strong>STAR stories</strong><small>{storyCount ? `${storyCount} saved · used for behavioral questions` : "Write your real stories once; behavioral answers use them"}</small></span>
              <button type="button" className="iwd-btn iwd-btn-ghost iwd-small" onClick={onEditStories}>{storyCount ? "Edit" : "Add"}</button>
            </div>
            {repo && <div className="iwd-extra-row">
              <FolderGit2 size={15} aria-hidden="true" />
              <span><strong>Code repository</strong><small>{repo.repo ? repoSummaryLine(repo.repo) : "Open a project folder: answers cite its files, and Analyze finds bugs in it"}</small></span>
              {repo.repo ? <>
                <button type="button" className="iwd-icon-btn" aria-label="View the repository map" title="Repository map" onClick={repo.onView}><MapIcon size={14} /></button>
                <button type="button" className="iwd-icon-btn" aria-label="Close the repository" title="Close the repository" onClick={repo.onRemove}><X size={14} /></button>
              </> : <button type="button" className="iwd-btn iwd-btn-ghost iwd-small" onClick={repo.onOpen} disabled={repo.opening}>{repo.opening && <Loader2 size={13} className="iwd-spin" aria-hidden="true" />}{repo.opening ? "Reading…" : "Open folder"}</button>}
            </div>}
          </>}
          <AnswerOptions web={!!web} setup={setup} onChange={onChange} />
          {!web && <AudioCheck setup={setup} capabilities={capabilities} onChange={onChange} stopRef={stopAudioTest} />}
        </>}
        <DesktopProfiles storageKey={web?.profileKey} setup={setup} onChange={profile => { setConsent(false); onChange(profile); }} />
        {web && type === "interview" && <button className="iwd-btn iwd-btn-soft" type="button" onClick={web.openReader}>Use classic interview reader</button>}
      </div>
    </details>

    </>}
    {web && (web.micIssue ? <Notice tone="error">{web.micIssue}</Notice> :
      <AudioCheck web setup={setup} capabilities={capabilities} onChange={onChange} stopRef={stopAudioTest} />)}
    {repo?.error && <Notice tone="error" onDismiss={repo.onDismissError}>{repo.error}</Notice>}
    {uploadError && <Notice tone="error" onDismiss={() => setUploadError("")}>{uploadError}</Notice>}
    {!web && <div className="iwd-start-minutes"><Clock3 size={14} aria-hidden="true" /><span>{minutesText}</span></div>}
    <label className="iwd-consent"><input type="checkbox" checked={consent} onChange={event => setConsent(event.target.checked)} /><span>{web && type === "interview" ? "All participants agree to AI assistance and the interview rules allow it." : CONSENT[type]}</span></label>
    <StepFooter onBack={onBack && (() => { stopAudioTest.current?.(); onBack(); })} primary={start}
      primaryLabel={!web && isFreePlan ? `${startLabel} (free)` : startLabel}
      disabled={!consent || blocked || uploading !== null || repo?.opening} />
  </div>;
}
