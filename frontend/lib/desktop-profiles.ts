import { readSetup, type DesktopSetup } from "./desktop-setup";

/**
 * Saved setups ("Amazon SDE loop", "HR round"): one click restores the company, role, files and answer
 * settings for that kind of interview. Kept on this device only.
 */
export type SetupProfile = { id: string; name: string; setup: DesktopSetup; updatedAt: number };

export const PROFILES_STORAGE_KEY = "iw.desktop.profiles.v1";
export const MAX_PROFILES = 12;
export const PROFILE_NAME_LIMIT = 40;

const cleanName = (value: unknown) => typeof value === "string" ? value.replace(/[\u0000-\u001f\u007f]/g, " ").replace(/\s+/g, " ").trim().slice(0, PROFILE_NAME_LIMIT) : "";

export function readProfiles(stored: string | null): SetupProfile[] {
  try {
    const parsed: unknown = stored ? JSON.parse(stored) : [];
    if (!Array.isArray(parsed)) return [];
    const profiles: SetupProfile[] = [];
    for (const item of parsed) {
      if (!item || typeof item !== "object" || Array.isArray(item)) continue;
      const raw = item as Record<string, unknown>;
      const name = cleanName(raw.name);
      const id = typeof raw.id === "string" && /^[\w-]{1,40}$/.test(raw.id) ? raw.id : "";
      if (!name || !id || profiles.some(profile => profile.id === id)) continue;
      // The stored setup goes through the same validation as the app's own saved setup.
      const setup = readSetup(JSON.stringify(raw.setup ?? {}));
      profiles.push({ id, name, setup, updatedAt: typeof raw.updatedAt === "number" && Number.isFinite(raw.updatedAt) ? raw.updatedAt : 0 });
    }
    return profiles.slice(0, MAX_PROFILES);
  } catch { return []; }
}

/** Save under a name. The same name (any letter case) replaces the older profile. */
export function saveProfile(profiles: SetupProfile[], name: string, setup: DesktopSetup, now = Date.now()): SetupProfile[] {
  const clean = cleanName(name);
  if (!clean) return profiles;
  const existing = profiles.find(profile => profile.name.toLowerCase() === clean.toLowerCase());
  const id = existing?.id ?? `p${now.toString(36)}${Math.random().toString(36).slice(2, 6)}`;
  const profile: SetupProfile = { id, name: clean, setup: { ...setup }, updatedAt: now };
  return [profile, ...profiles.filter(item => item.id !== id)].slice(0, MAX_PROFILES);
}

export function deleteProfile(profiles: SetupProfile[], id: string): SetupProfile[] {
  return profiles.filter(profile => profile.id !== id);
}

/** Load a profile, keeping this computer's microphone choice. */
export function applyProfile(current: DesktopSetup, profile: SetupProfile): DesktopSetup {
  return { ...profile.setup, microphoneId: current.microphoneId };
}
