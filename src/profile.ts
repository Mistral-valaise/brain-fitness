import {
  type AvatarParts,
  normalizeAvatar,
  randomAvatar,
} from "./avatar.js";

const PROFILE_KEY = "brain-fitness-profile-v1";

export interface PlayerProfile {
  name: string;
  avatar: AvatarParts;
}

const VALID_NAME = /^[\p{L}\p{M}\p{N} _-]{1,20}$/u;

export function cleanNickname(raw: string): string {
  return raw.trim().replace(/\s+/g, " ").slice(0, 20);
}

export function isValidNickname(raw: string): boolean {
  const cleaned = cleanNickname(raw);
  return cleaned.length >= 1 && cleaned.length <= 20 && VALID_NAME.test(cleaned);
}

export function loadProfile(): PlayerProfile {
  try {
    const raw = JSON.parse(localStorage.getItem(PROFILE_KEY) || "null");
    if (raw && typeof raw === "object") {
      return {
        name: typeof raw.name === "string" ? cleanNickname(raw.name) : "",
        avatar: normalizeAvatar(raw.avatar),
      };
    }
  } catch {
    // Storage unavailable; use fresh ephemeral avatar.
  }
  return { name: "", avatar: randomAvatar() };
}

export function saveProfile(profile: PlayerProfile): void {
  try {
    localStorage.setItem(
      PROFILE_KEY,
      JSON.stringify({
        name: cleanNickname(profile.name),
        avatar: normalizeAvatar(profile.avatar),
      }),
    );
  } catch {
    // Ignore storage quota or private-mode errors.
  }
}
