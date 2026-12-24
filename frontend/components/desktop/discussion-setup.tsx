"use client";
import type { ComponentProps } from "react";
import { ANSWER_LANGUAGES } from "@/lib/desktop-setup";
import { discussionSettings, type DiscussionSettings } from "@/lib/discussion";
import { shortcutLabel } from "@/lib/desktop-shortcuts";
import { SPEECH_LANGUAGE_OPTIONS } from "@/lib/streaming-speech-config";
import { AudioCheck } from "./desktop-setup-audio";
import { FieldLabel } from "./desktop-ui";

export function DiscussionSetup({ setup, onChange, capabilities, stopRef, web }: ComponentProps<typeof AudioCheck>) {
  const d = setup.discussion;
  const roomOnly = capabilities.systemAudio === "none";
  const room = !web && (d.shared || roomOnly);
  const set = (change: Partial<DiscussionSettings>) => onChange({ ...setup, discussion: discussionSettings({ ...d, ...change }) });
  return <>
    <div className={web ? "web-turn-mode" : "iwd-grid"}>
      {!web && <div className="iwd-field">
        <FieldLabel htmlFor="gd-source">Audio</FieldLabel>
        <div className="iwd-select"><select id="gd-source" value={room ? "room" : "online"} disabled={roomOnly} onChange={e => set({ shared: e.target.value === "room" })}>
          <option value="online">Online · mic + call</option><option value="room">Room · shared mic</option>
        </select></div>
      </div>}
      <div className="iwd-field">
        <FieldLabel htmlFor="gd-mode">Turn detection</FieldLabel>
        <div className="iwd-select"><select id="gd-mode" value={room ? "manual" : d.detection} disabled={room} onChange={e => set({ detection: e.target.value as DiscussionSettings["detection"] })}>
          <option value="assisted">Direct calls + suggestions</option><option value="direct">Direct calls only</option><option value="manual">Manual only</option>
        </select></div>
      </div>
    </div>
    {!room && d.detection !== "manual" && <>
      <div className="iwd-grid">
        <div className="iwd-field"><FieldLabel htmlFor="gd-name">Your spoken name</FieldLabel>
          <input id="gd-name" value={d.name} maxLength={70} placeholder="e.g. Vinod" onChange={e => set({ name: e.target.value })} /></div>
        <div className="iwd-field"><FieldLabel htmlFor="gd-number">Candidate number</FieldLabel>
          <input id="gd-number" value={d.number} maxLength={3} inputMode="numeric" placeholder="Optional, e.g. 4" onChange={e => set({ number: e.target.value })} /></div>
      </div>
      <div className="iwd-field"><FieldLabel htmlFor="gd-aliases">Other names or spellings</FieldLabel>
        <input id="gd-aliases" value={d.aliases} maxLength={160} placeholder="e.g. Vinu, వినోద్" onChange={e => set({ aliases: e.target.value })} /></div>
    </>}
    <div className="iwd-field"><FieldLabel htmlFor="gd-topic">Discussion topic</FieldLabel>
      <input id="gd-topic" value={d.topic} maxLength={350} placeholder="Leave blank to follow the conversation" onChange={e => set({ topic: e.target.value })} /></div>
    <p className="iwd-hint">{room ? "A shared mic can’t identify you. Choose My turn whenever you want a suggestion." :
      d.detection === "manual" ? "Only you can request a suggestion." :
      ![d.name, d.aliases, d.number].some(s => s.trim()) ? "Enter a name or number for automatic replies." :
      web ? "Direct invitations trigger a reply. A shared mic can miss names or overlapping voices." :
      "Only direct invitations trigger a reply. Use headphones to keep your mic separate from the call."}
      {" "}Use <strong>My turn</strong>{!web && setup.shortcuts && <> or <kbd>{shortcutLabel("answer", capabilities.platform)}</kbd></>} at any time.</p>
    <div className="iwd-grid">
      <div className="iwd-field"><FieldLabel htmlFor="gd-speech">Spoken languages</FieldLabel>
        <div className="iwd-select"><select id="gd-speech" value={setup.speechLanguage} onChange={e => onChange({ ...setup, speechLanguage: SPEECH_LANGUAGE_OPTIONS.find(o => o.value === e.target.value)?.value ?? "en" })}>
          {SPEECH_LANGUAGE_OPTIONS.map(o => <option key={o.value} value={o.value}>{o.label}</option>)}
        </select></div>
      </div>
      <div className="iwd-field"><FieldLabel htmlFor="gd-language">Answer language</FieldLabel>
        <div className="iwd-select"><select id="gd-language" value={setup.language} onChange={e => onChange({ ...setup, language: e.target.value })}>
          {ANSWER_LANGUAGES.map(language => <option key={language}>{language}</option>)}
        </select></div>
      </div>
    </div>
    <details className="iwd-more"><summary>{web ? "Timing and privacy" : "Timing, privacy and audio"}</summary><div className="iwd-more-body">
      <div className="iwd-field"><FieldLabel htmlFor="gd-time">Speaking time</FieldLabel>
        <div className="iwd-select"><select id="gd-time" value={d.seconds} onChange={e => set({ seconds: Number(e.target.value) as DiscussionSettings["seconds"] })}>
          <option value={10}>Quick · about 10 seconds</option><option value={20}>Natural · 15–25 seconds</option><option value={40}>Extended · about 40 seconds</option>
        </select></div>
      </div>
      {!web && <label className="iwd-consent"><input type="checkbox" checked={setup.shortcuts} onChange={e => onChange({ ...setup, shortcuts: e.target.checked })} />Keyboard shortcuts</label>}
      <label className="iwd-consent"><input type="checkbox" checked={setup.saveSessions} onChange={e => onChange({ ...setup, saveSessions: e.target.checked })} />Save prompts and suggestions to {web ? "Past interviews" : "Past Sessions"}</label>
      {!web && <AudioCheck setup={setup} onChange={onChange} capabilities={room ? { ...capabilities, systemAudio: "none" } : capabilities} stopRef={stopRef} />}
    </div></details>
  </>;
}
