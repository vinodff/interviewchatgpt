"use client";
import { useEffect, useState, type FormEvent } from "react";
import { ChevronDown, Save, Trash2 } from "lucide-react";
import { PROFILES_STORAGE_KEY, PROFILE_NAME_LIMIT, applyProfile, deleteProfile, readProfiles, saveProfile, type SetupProfile } from "@/lib/desktop-profiles";
import type { DesktopSetup } from "@/lib/desktop-setup";
import { FieldLabel } from "./desktop-ui";

type Props = { storageKey?: string; setup: DesktopSetup; onChange: (setup: DesktopSetup) => void };

/** Saved setups: pick one to fill in this session, or save the current one under a name. */
export function DesktopProfiles({ setup, onChange, storageKey = PROFILES_STORAGE_KEY }: Props) {
  // This step only renders in the browser after sign-in, so storage can be read while rendering.
  const [profiles, setProfiles] = useState<SetupProfile[]>(() => {
    try { return readProfiles(typeof window === "undefined" ? null : window.localStorage.getItem(storageKey)); } catch { return []; }
  });
  const [selected, setSelected] = useState("");
  const [naming, setNaming] = useState(false);
  const [name, setName] = useState("");
  const [status, setStatus] = useState("");
  useEffect(() => { if (!status) return; const timer = setTimeout(() => setStatus(""), 2500); return () => clearTimeout(timer); }, [status]);

  function store(next: SetupProfile[]) {
    setProfiles(next);
    try { window.localStorage.setItem(storageKey, JSON.stringify(next)); } catch { setStatus("Couldn’t save on this device."); }
  }
  function choose(id: string) {
    setSelected(id);
    const profile = profiles.find(item => item.id === id);
    if (profile) { onChange(applyProfile(setup, profile)); setStatus(`Loaded “${profile.name}”.`); }
  }
  function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const clean = name.trim();
    if (!clean) return;
    const next = saveProfile(profiles, clean, setup);
    store(next);
    setSelected(next[0]?.id ?? "");
    setNaming(false); setStatus(`Saved “${clean}”.`);
  }
  function remove() {
    const profile = profiles.find(item => item.id === selected);
    if (!profile) return;
    store(deleteProfile(profiles, profile.id));
    setSelected(""); setStatus(`Deleted “${profile.name}”.`);
  }
  function startNaming() {
    const current = profiles.find(item => item.id === selected);
    setName(current?.name || [setup.company, setup.role].filter(Boolean).join(" · ").slice(0, PROFILE_NAME_LIMIT));
    setNaming(true);
  }

  return <div className="iwd-field iwd-profiles">
    <FieldLabel htmlFor="iwd-profile" tip="Save the company, role, files and answer settings for a kind of interview, then load them in one click next time. Kept on this device.">Profile</FieldLabel>
    {naming ? <form className="iwd-profile-row" onSubmit={save}>
      <input autoFocus value={name} maxLength={PROFILE_NAME_LIMIT} placeholder="e.g. Amazon SDE loop" aria-label="Profile name" onChange={event => setName(event.target.value)} />
      <button type="submit" className="iwd-btn iwd-btn-primary iwd-small" disabled={!name.trim()}>Save</button>
      <button type="button" className="iwd-btn iwd-btn-ghost iwd-small" onClick={() => setNaming(false)}>Cancel</button>
    </form> : <div className="iwd-profile-row">
      <div className="iwd-select"><select id="iwd-profile" value={selected} onChange={event => choose(event.target.value)}>
        <option value="">{profiles.length ? "Load a saved profile…" : "No saved profiles yet"}</option>
        {profiles.map(profile => <option key={profile.id} value={profile.id}>{profile.name}</option>)}
      </select><ChevronDown size={14} aria-hidden="true" /></div>
      <button type="button" className="iwd-icon-btn" aria-label="Save this setup as a profile" title="Save this setup as a profile" onClick={startNaming}><Save size={14} /></button>
      {selected && <button type="button" className="iwd-icon-btn" aria-label="Delete this profile" title="Delete this profile" onClick={remove}><Trash2 size={14} /></button>}
    </div>}
    {status && <span className="iwd-counter" role="status">{status}</span>}
  </div>;
}
