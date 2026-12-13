/**
 * Customizable anonymous SVG avatar system inspired by Kritzel.
 * 12 body colors × 8 eyes × 8 mouths × 8 accessories = 6,144 distinct avatars.
 * All shapes are bold in a 64×64 viewBox so they stay crisp from 28 px to 120 px.
 */
export interface AvatarParts {
  body: number;
  eyes: number;
  mouth: number;
  accessory: number;
}

export const AVATAR_COUNTS = {
  body: 12,
  eyes: 8,
  mouth: 8,
  accessory: 8,
} as const;

export const AVATAR_PART_NAMES = ["body", "eyes", "mouth", "accessory"] as const;
export type AvatarPart = (typeof AVATAR_PART_NAMES)[number];

export const BODY_COLORS = [
  "#9ee86f", // lime
  "#84b6ff", // sky
  "#b49cff", // lavender
  "#ffab8a", // coral
  "#ffd966", // honey
  "#6ce6c6", // mint
  "#ff9ec7", // rose
  "#7de3f4", // cyan
  "#ffc470", // apricot
  "#c6e878", // pistachio
  "#d5a8ff", // orchid
  "#96d4b0", // sage
] as const;

const INK = "#192041";
const WHITE = "#ffffff";

const EYES: readonly string[] = [
  `<circle cx="23" cy="27" r="3.5" fill="${INK}"/><circle cx="41" cy="27" r="3.5" fill="${INK}"/>`,
  `<circle cx="22" cy="27" r="5" fill="${INK}"/><circle cx="42" cy="27" r="5" fill="${INK}"/><circle cx="23.5" cy="25.5" r="1.5" fill="${WHITE}"/><circle cx="43.5" cy="25.5" r="1.5" fill="${WHITE}"/>`,
  `<ellipse cx="23" cy="27" rx="3" ry="5.5" fill="${INK}"/><ellipse cx="41" cy="27" rx="3" ry="5.5" fill="${INK}"/>`,
  `<path d="M18 29q5-7 10 0M36 29q5-7 10 0" stroke="${INK}" stroke-width="3" stroke-linecap="round" fill="none"/>`,
  `<path d="M18 27h10M36 27h10" stroke="${INK}" stroke-width="3" stroke-linecap="round" fill="none"/>`,
  `<circle cx="23" cy="27" r="3.5" fill="${INK}"/><path d="M36 28q5-6 10 0" stroke="${INK}" stroke-width="3" stroke-linecap="round" fill="none"/>`,
  `<circle cx="23" cy="29" r="3.5" fill="${INK}"/><circle cx="41" cy="29" r="3.5" fill="${INK}"/><path d="M17 21l10 2M47 21l-10 2" stroke="${INK}" stroke-width="3" stroke-linecap="round" fill="none"/>`,
  `<circle cx="22" cy="27" r="6.5" fill="${WHITE}" stroke="${INK}" stroke-width="2"/><circle cx="42" cy="27" r="6.5" fill="${WHITE}" stroke="${INK}" stroke-width="2"/><circle cx="23.5" cy="28" r="3" fill="${INK}"/><circle cx="40.5" cy="28" r="3" fill="${INK}"/>`,
];

const MOUTHS: readonly string[] = [
  `<path d="M23 42q9 9 18 0" stroke="${INK}" stroke-width="3" stroke-linecap="round" fill="none"/>`,
  `<path d="M22 41h20q-2 11-10 11t-10-11z" fill="${INK}"/>`,
  `<path d="M25 45h14" stroke="${INK}" stroke-width="3" stroke-linecap="round" fill="none"/>`,
  `<circle cx="32" cy="46" r="4" fill="${INK}"/>`,
  `<path d="M25 45q9 5 16-3" stroke="${INK}" stroke-width="3" stroke-linecap="round" fill="none"/>`,
  `<path d="M22 45q3-4 6 0t7 0 7 0" stroke="${INK}" stroke-width="3" stroke-linecap="round" fill="none"/>`,
  `<path d="M24 48q8-7 16 0" stroke="${INK}" stroke-width="3" stroke-linecap="round" fill="none"/>`,
  `<path d="M22 41h20q-2 11-10 11t-10-11z" fill="${INK}"/><path d="M26 41h12v3.5h-12z" fill="${WHITE}"/>`,
];

const ACCESSORIES: readonly string[] = [
  "",
  // Beanie
  `<path d="M0 0h64v17q-32 9-64 0z" fill="${INK}"/><path d="M3 13q29 8 58 0" stroke="${WHITE}" stroke-width="2.5" stroke-linecap="round" fill="none"/>`,
  // Bow tie
  `<path d="M32 59l-9-5v10zM32 59l9-5v10z" fill="${INK}"/><circle cx="32" cy="59" r="2.2" fill="${WHITE}"/>`,
  // Glasses
  `<rect x="13" y="19" width="17" height="16" rx="6" fill="${WHITE}" fill-opacity="0.35"/><rect x="34" y="19" width="17" height="16" rx="6" fill="${WHITE}" fill-opacity="0.35"/><rect x="13" y="19" width="17" height="16" rx="6" stroke="${INK}" stroke-width="2.5" fill="none"/><rect x="34" y="19" width="17" height="16" rx="6" stroke="${INK}" stroke-width="2.5" fill="none"/><path d="M30 26h4M13 25l-7-2M51 25l7-2" stroke="${INK}" stroke-width="2.5" stroke-linecap="round"/>`,
  // Headphones
  `<path d="M7 30q0-25 25-25t25 25" stroke="${INK}" stroke-width="4" fill="none"/><rect x="0" y="24" width="9" height="18" rx="4" fill="${INK}"/><rect x="55" y="24" width="9" height="18" rx="4" fill="${INK}"/>`,
  // Headband
  `<path d="M3 18q29-9 58 0" stroke="${INK}" stroke-width="9" fill="none"/><path d="M3 18q29-9 58 0" stroke="${WHITE}" stroke-width="5.5" fill="none"/>`,
  // Moustache
  `<path d="M32 37c-3-4-10-4-14 2 5 2 11 1 14-2 3 3 9 4 14 2-4-6-11-6-14-2z" fill="${INK}" stroke="${INK}" stroke-width="1.5" stroke-linejoin="round"/>`,
  // Star badge
  `<path d="M49 6L51.1 11.1L56.6 11.5L52.4 15.1L53.7 20.5L49 17.6L44.3 20.5L45.6 15.1L41.4 11.5L46.9 11.1Z" fill="${WHITE}" stroke="${INK}" stroke-width="2" stroke-linejoin="round"/>`,
];

const wrap = (value: number, count: number) =>
  ((Math.trunc(Number.isFinite(value) ? value : 0) % count) + count) % count;

export function normalizeAvatar(input: unknown): AvatarParts {
  if (typeof input === "number" && Number.isInteger(input)) {
    return {
      body: wrap(input * 2, AVATAR_COUNTS.body),
      eyes: wrap(input, AVATAR_COUNTS.eyes),
      mouth: wrap(input, AVATAR_COUNTS.mouth),
      accessory: wrap(input, AVATAR_COUNTS.accessory),
    };
  }
  const obj = (input && typeof input === "object" ? input : {}) as Record<
    string,
    unknown
  >;
  return {
    body: wrap(Number(obj.body ?? 0), AVATAR_COUNTS.body),
    eyes: wrap(Number(obj.eyes ?? 0), AVATAR_COUNTS.eyes),
    mouth: wrap(Number(obj.mouth ?? 0), AVATAR_COUNTS.mouth),
    accessory: wrap(Number(obj.accessory ?? 0), AVATAR_COUNTS.accessory),
  };
}

export function avatarKey(avatar: AvatarParts): string {
  const n = normalizeAvatar(avatar);
  return `${n.body}-${n.eyes}-${n.mouth}-${n.accessory}`;
}

export function stepAvatarPart(
  avatar: AvatarParts,
  part: AvatarPart,
  delta: -1 | 1,
): AvatarParts {
  const n = normalizeAvatar(avatar);
  const count = AVATAR_COUNTS[part];
  return { ...n, [part]: (n[part] + delta + count) % count };
}

export function randomAvatar(rng: () => number = Math.random): AvatarParts {
  return {
    body: Math.floor(rng() * AVATAR_COUNTS.body),
    eyes: Math.floor(rng() * AVATAR_COUNTS.eyes),
    mouth: Math.floor(rng() * AVATAR_COUNTS.mouth),
    accessory: Math.floor(rng() * AVATAR_COUNTS.accessory),
  };
}

export function differentRandomAvatar(
  current: AvatarParts,
  rng: () => number = Math.random,
): AvatarParts {
  const curKey = avatarKey(current);
  for (let i = 0; i < 8; i++) {
    const candidate = randomAvatar(rng);
    if (avatarKey(candidate) !== curKey) return candidate;
  }
  return stepAvatarPart(current, "body", 1);
}

export function renderAvatarSvg(
  avatar: AvatarParts | number,
  size = 44,
  label = "",
): string {
  const n = normalizeAvatar(avatar);
  const roleAttr = label
    ? ` role="img" aria-label="${label.replace(/"/g, "&quot;")}"`
    : ' aria-hidden="true"';
  return `<span class="bf-avatar" data-avatar="${avatarKey(n)}"${roleAttr} style="width:${size}px;height:${size}px"><svg viewBox="0 0 64 64" width="${size}" height="${size}" aria-hidden="true"><rect width="64" height="64" fill="${BODY_COLORS[n.body]}"/>${EYES[n.eyes]}${MOUTHS[n.mouth]}${ACCESSORIES[n.accessory]}</svg></span>`;
}

export const AVATAR_PART_LABELS: Record<AvatarPart, string> = {
  body: "Farbe|Color|Couleur|Color",
  eyes: "Augen|Eyes|Yeux|Ojos",
  mouth: "Mund|Mouth|Bouche|Boca",
  accessory: "Extra|Extra|Accessoire|Extra",
};
