"use client";
import { ChevronDown, Eye, History, Keyboard, Sparkles, Zap } from "lucide-react";
import { CODING_HELP_OPTIONS, CODING_LANGUAGES, CUSTOM_INSTRUCTIONS_LIMIT, DELIVERY_OPTIONS, LENGTH_OPTIONS, type CodingLanguage, type DesktopSetup } from "@/lib/desktop-setup";
import { SPEECH_LANGUAGE_OPTIONS } from "@/lib/streaming-speech-config";
import { FieldLabel, Segmented, StepFooter, ToggleRow } from "./desktop-ui";

type Props = { setup: DesktopSetup; onChange: (setup: DesktopSetup) => void; onBack: () => void; onNext: () => void };

export function DesktopSetupOptions({ setup, onChange, onBack, onNext }: Props) {
  const set = (patch: Partial<DesktopSetup>) => onChange({ ...setup, ...patch });
  return <div className="iwd-body">
    <p className="iwd-lead">How answers look and behave. You can change format, length, coding help, Glance and Auto answer while you’re live.</p>
    <FieldLabel tip="Talking points are easiest to glance at while you speak. Natural reads like spoken sentences. Steps numbers each part.">Answer format</FieldLabel>
    <Segmented label="Answer format" value={setup.delivery} onChange={delivery => set({ delivery })} options={DELIVERY_OPTIONS.map(option => ({ ...option }))} />
    <FieldLabel tip="Short is about 50 words, Medium about 120, Detailed about 220. Code answers are as long as the code needs.">Answer length</FieldLabel>
    <Segmented label="Answer length" value={setup.length} onChange={length => set({ length })} options={LENGTH_OPTIONS.map(option => ({ ...option }))} />
    <div className="iwd-grid">
      <div className="iwd-field">
        <FieldLabel htmlFor="iwd-coding-help" tip="Full code writes the solution. Approach gives the steps and complexity. Hints give 2–3 nudges so you solve it yourself. Each answer has a button for the next step.">Coding help</FieldLabel>
        <div className="iwd-select"><select id="iwd-coding-help" value={setup.codingHelp} onChange={event => set({ codingHelp: CODING_HELP_OPTIONS.find(option => option.value === event.target.value)?.value ?? "full" })}>
          {CODING_HELP_OPTIONS.map(option => <option key={option.value} value={option.value}>{option.label}</option>)}
        </select><ChevronDown size={14} aria-hidden="true" /></div>
      </div>
      <div className="iwd-field">
        <FieldLabel htmlFor="iwd-coding-language" tip="Used when a question doesn't name a language. Auto uses the language on your screen, else Python.">Coding language</FieldLabel>
        <div className="iwd-select"><select id="iwd-coding-language" value={setup.codingLanguage} onChange={event => set({ codingLanguage: (CODING_LANGUAGES as readonly string[]).includes(event.target.value) ? event.target.value as CodingLanguage : "auto" })}>
          {CODING_LANGUAGES.map(language => <option key={language} value={language}>{language === "auto" ? "Auto" : language}</option>)}
        </select><ChevronDown size={14} aria-hidden="true" /></div>
      </div>
    </div>
    <div className="iwd-field">
      <FieldLabel htmlFor="iwd-speech-language" tip="What speech recognition listens for. Pick a mix if you or the interviewer switch between English and another language mid-sentence. Answers use the answer language from the previous step.">Speech recognition</FieldLabel>
      <div className="iwd-select"><select id="iwd-speech-language" value={setup.speechLanguage} onChange={event => set({ speechLanguage: SPEECH_LANGUAGE_OPTIONS.find(option => option.value === event.target.value)?.value ?? "en" })}>
        {SPEECH_LANGUAGE_OPTIONS.map(option => <option key={option.value} value={option.value}>{option.label}</option>)}
      </select><ChevronDown size={14} aria-hidden="true" /></div>
    </div>
    <ToggleRow checked={setup.humanize} onChange={humanize => set({ humanize })} icon={<Sparkles size={15} />} label="Humanize" tip="Answers use plain, varied sentences instead of stiff, AI-sounding phrasing." />
    <ToggleRow checked={setup.glance} onChange={glance => set({ glance })} icon={<Eye size={15} />} label="Start in Glance mode" badge="BETA" tip="Shows a three-point summary of each answer. Short answers always show in full.">
      Press <kbd>Ctrl</kbd>+<kbd>G</kbd> during the session to switch Glance on or off.
    </ToggleRow>
    <ToggleRow checked={setup.autoAnswer} onChange={autoAnswer => set({ autoAnswer })} icon={<Zap size={15} />} label="Auto AI answer" badge="BETA" tip="On: questions are answered as soon as they’re heard. Off: questions wait until you press Answer." />
    <ToggleRow checked={setup.shortcuts} onChange={shortcuts => set({ shortcuts })} icon={<Keyboard size={15} />} label="Keyboard shortcuts" tip="Drive the overlay from any app without touching the mouse. Turn this off if the keys clash with your code editor.">
      <kbd>Ctrl</kbd>+<kbd>Alt</kbd>+<kbd>Enter</kbd> answers, <kbd>Ctrl</kbd>+<kbd>Alt</kbd>+<kbd>A</kbd> analyzes your screen, <kbd>Ctrl</kbd>+<kbd>Alt</kbd>+<kbd>H</kbd> hides the window. The live menu lists them all.
    </ToggleRow>
    <ToggleRow checked={setup.saveSessions} onChange={saveSessions => set({ saveSessions })} icon={<History size={15} />} label="Save to Past Sessions" tip="On: questions and answers are kept so you can review, export or debrief them later, and delete them any time. Off: nothing is saved, the session is titled “not saved”, and you can still debrief it right after it ends.">
      {setup.saveSessions ? "You can delete a saved session from its debrief." : "This session won’t be saved anywhere. Live minutes are still counted."}
    </ToggleRow>
    <div className="iwd-field">
      <FieldLabel htmlFor="iwd-instructions" tip="Style wishes for every answer, like length or format. Grounding and honesty rules still apply.">Custom instructions (optional)</FieldLabel>
      <textarea id="iwd-instructions" rows={3} maxLength={CUSTOM_INSTRUCTIONS_LIMIT} value={setup.customInstructions} placeholder="e.g. Write in points and be concise." onChange={event => set({ customInstructions: event.target.value.slice(0, CUSTOM_INSTRUCTIONS_LIMIT) })} />
      <span className="iwd-counter" aria-live="polite">{setup.customInstructions.length} / {CUSTOM_INSTRUCTIONS_LIMIT}</span>
    </div>
    <StepFooter onBack={onBack} primary={onNext} primaryLabel="Continue" />
  </div>;
}
