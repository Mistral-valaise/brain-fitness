/**
 * Five new evidence-based & Skillz-inspired cognitive exercises plus unified
 * 12-discipline metadata, star ratings (1–5★) and 4-domain skill profiles.
 *
 * All generators are pure (DOM-free) so both browser solo play and Node room
 * servers can import the compiled module identically.
 */

export type DomainId = "memory" | "focus" | "logic" | "perception";

export interface DisciplineMeta {
  id: number;
  slug: string;
  domain: DomainId;
  icon: string;
  names: string; // de|en|fr|es
  shortDesc: string; // de|en|fr|es
  ordered?: boolean; // whether choice array order matters
}

export const DOMAIN_LABELS: Record<DomainId, string> = {
  memory: "Gedächtnis|Memory|Mémoire|Memoria",
  focus: "Fokus & Tempo|Focus & Speed|Focus & Vitesse|Foco y velocidad",
  logic: "Logik & Rechnen|Logic & Math|Logique & Calcul|Lógica y cálculo",
  perception:
    "Wahrnehmung & Reflex|Perception & Reflex|Perception & Réflexe|Percepción y reflejo",
};

export const DISCIPLINES: readonly DisciplineMeta[] = [
  {
    id: 0,
    slug: "pattern",
    domain: "memory",
    icon: "memory",
    names: "Muster merken|Pattern recall|Mémoire visuelle|Memoria visual",
    shortDesc:
      "Positionen merken & abrufen|Memorize & recall tile positions|Mémorise et retrouve les cases|Memoriza y recuerda casillas",
  },
  {
    id: 1,
    slug: "odd",
    domain: "focus",
    icon: "focus",
    names:
      "Unterschied finden|Odd one out|Trouve l’intrus|Encuentra el intruso",
    shortDesc:
      "Abweichenden Pfeil erkennen|Spot the different arrow|Repère la flèche différente|Detecta la flecha distinta",
  },
  {
    id: 2,
    slug: "math",
    domain: "logic",
    icon: "math",
    names: "Kopfrechnen|Mental math|Calcul mental|Cálculo mental",
    shortDesc:
      "Schnell im Kopf rechnen|Solve quick arithmetic|Calcule vite de tête|Calcula rápido de cabeza",
  },
  {
    id: 3,
    slug: "series",
    domain: "logic",
    icon: "series",
    names: "Zahlenfolgen|Sequences|Suites logiques|Secuencias",
    shortDesc:
      "Regel erkennen & fortsetzen|Find the next number|Trouve le nombre suivant|Encuentra el siguiente número",
  },
  {
    id: 4,
    slug: "missing",
    domain: "logic",
    icon: "missing",
    names: "Fehlende Zahl|Missing number|Nombre manquant|Número oculto",
    shortDesc:
      "Unbekannte in Gleichungen|Solve the unknown value|Trouve l’inconnue|Halla el valor oculto",
  },
  {
    id: 5,
    slug: "nback",
    domain: "memory",
    icon: "back",
    names: "N-Back|N-Back|N-Back|N-Back",
    shortDesc:
      "Arbeitsgedächtnis N Schritte zurück|Match letters N turns ago|Compare N étapes en arrière|Compara N pasos atrás",
  },
  {
    id: 6,
    slug: "stroop",
    domain: "focus",
    icon: "ink",
    names: "Farbfokus|Color focus|Défi couleur|Foco de color",
    shortDesc:
      "Schriftfarbe statt Wort wählen|Pick ink color, ignore word|Choisis l’encre, pas le mot|Elige la tinta, no la palabra",
  },
  {
    id: 7,
    slug: "schulte",
    domain: "focus",
    icon: "schulte",
    names: "Schulte-Tabelle|Schulte Grid|Table de Schulte|Tabla de Schulte",
    shortDesc:
      "Zahlen in Reihenfolge tippen|Tap numbers in fast sequence|Touche les nombres dans l’ordre|Toca los números en orden",
    ordered: true,
  },
  {
    id: 8,
    slug: "trail",
    domain: "memory",
    icon: "trail",
    names: "Pfad-Gedächtnis|Spatial Trail|Parcours mémoire|Ruta espacial",
    shortDesc:
      "Leuchtpfad vorwärts & rückwärts|Replay glowing path in order|Rejoue le trajet lumineux|Repite la ruta luminosa",
    ordered: true,
  },
  {
    id: 9,
    slug: "shade",
    domain: "perception",
    icon: "shade",
    names: "Farbnuance|Color Shade|Nuance de couleur|Matiz de color",
    shortDesc:
      "Feinen Farbunterschied finden|Spot the subtle color shade|Repère la nuance différente|Detecta el matiz distinto",
  },
  {
    id: 10,
    slug: "reflex",
    domain: "perception",
    icon: "reflex",
    names: "Reaktions-Blitz|Reflex Go/No-Go|Réflexe Go/Stop|Reflejo Go/Stop",
    shortDesc:
      "Bei Grün tippen, bei Rot stoppen|Tap on Go, hold on Stop|Touche au vert, bloque au rouge|Toca en verde, frena en rojo",
  },
  {
    id: 11,
    slug: "pairs",
    domain: "memory",
    icon: "pairs",
    names: "Symbol-Paare|Memory Pairs|Paires de symboles|Pares de símbolos",
    shortDesc:
      "Passendes Symbol-Paar merken|Remember & match the symbol pair|Mémorise et retrouve la paire|Memoriza y halla el par",
  },
];

export const PAIR_SYMBOLS = [
  "star",
  "heart",
  "bolt",
  "leaf",
  "diamond",
  "bell",
  "crown",
  "anchor",
  "flame",
  "key",
  "gem",
  "clover",
] as const;

const rand = (n: number, rng: () => number = Math.random) =>
  Math.floor(rng() * n);

function shuffle<T>(arr: T[], rng: () => number = Math.random): T[] {
  for (let i = arr.length - 1; i > 0; i--) {
    const j = rand(i + 1, rng);
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

export interface ExtraPrompt {
  size: number;
  cols?: number;
  cells: number[];
  answers: number[];
  ordered?: boolean;
  prompt: string;
  // Schulte
  numbers?: number[];
  dir?: 1 | -1;
  // Trail
  path?: number[];
  reverse?: boolean;
  // Shade
  baseColor?: string;
  oddColor?: string;
  oddIndex?: number;
  // Reflex
  go?: boolean;
  cueKind?: number; // 0 = stop/red, 1 = go/green, 2 = decoy/amber
  windowMs?: number;
  // Pairs
  symbols?: number[];
  targetSymbol?: number;
}

/**
 * Generates a single prompt for extra games 7..11 at level 1..10.
 */
export function extraQuestion(
  game: number,
  level: number,
  rng: () => number = Math.random,
): ExtraPrompt {
  const lv = Math.max(1, Math.min(10, Math.trunc(level)));

  // 7: Schulte-Tabelle (tap 1..N or N..1 in sequence)
  if (game === 7) {
    const size = lv <= 3 ? 3 : lv <= 8 ? 4 : 5;
    const total = size * size;
    const dir: 1 | -1 = lv === 7 || lv === 8 || lv === 10 ? -1 : 1;
    const numbers = shuffle(
      Array.from({ length: total }, (_, i) => i + 1),
      rng,
    );
    const orderedNums = Array.from({ length: total }, (_, i) =>
      dir === 1 ? i + 1 : total - i,
    );
    const answers = orderedNums.map((num) => numbers.indexOf(num));
    return {
      size,
      cells: Array.from({ length: total }, (_, i) => i),
      numbers,
      dir,
      answers,
      ordered: true,
      prompt: dir === 1 ? `1 → ${total}` : `${total} → 1`,
    };
  }

  // 8: Pfad-Gedächtnis (Spatial Trail / Corsi Block)
  if (game === 8) {
    const size = lv <= 3 ? 3 : lv <= 7 ? 4 : 5;
    const total = size * size;
    const pathLen = Math.min(8, 2 + Math.ceil(lv * 0.6));
    const reverse = lv >= 6;
    const path = shuffle(
      Array.from({ length: total }, (_, i) => i),
      rng,
    ).slice(0, pathLen);
    return {
      size,
      cells: Array.from({ length: total }, (_, i) => i),
      path,
      reverse,
      answers: reverse ? [...path].reverse() : [...path],
      ordered: true,
      prompt: reverse ? "↺" : "→",
    };
  }

  // 9: Farbnuance (Color Shade / Odd Color Out)
  if (game === 9) {
    const size = lv === 1 ? 2 : lv <= 4 ? 3 : lv <= 7 ? 4 : 5;
    const total = size * size;
    const hue = rand(360, rng);
    const sat = 56 + rand(22, rng);
    const light = 42 + rand(14, rng);
    const deltaL = Math.max(6, Math.round(23 - lv * 1.6));
    const deltaH = Math.max(4, Math.round(18 - lv * 1.2));
    const sign = rand(2, rng) ? 1 : -1;
    const oddLight = Math.max(18, Math.min(82, light + sign * deltaL));
    const oddHue = (hue + sign * deltaH + 360) % 360;
    const oddIndex = rand(total, rng);
    return {
      size,
      cells: Array.from({ length: total }, (_, i) => i),
      answers: [oddIndex],
      baseColor: `hsl(${hue} ${sat}% ${light}%)`,
      oddColor: `hsl(${oddHue} ${sat}% ${oddLight}%)`,
      oddIndex,
      prompt: "",
    };
  }

  // 10: Reaktions-Blitz (Go / No-Go Impulse Control)
  if (game === 10) {
    const go = rng() < 0.62;
    const cueKind = go ? 1 : rng() < 0.7 ? 0 : 2;
    const windowMs = Math.max(950, 2000 - lv * 95);
    return {
      size: 2,
      cells: [0, 1],
      answers: [go ? 1 : 0],
      go,
      cueKind,
      windowMs,
      prompt: "",
    };
  }

  // 11: Symbol-Paare (Memory Match)
  const cols = lv <= 3 ? 3 : 4;
  const rows = lv <= 3 ? 2 : lv <= 7 ? 3 : 4;
  const total = cols * rows;
  const pairCount = total / 2;
  const chosenIcons = shuffle(
    Array.from({ length: PAIR_SYMBOLS.length }, (_, i) => i),
    rng,
  ).slice(0, pairCount);
  const symbols = shuffle([...chosenIcons, ...chosenIcons], rng);
  const targetSymbol = chosenIcons[rand(pairCount, rng)];
  const answers: number[] = [];
  symbols.forEach((sym, idx) => {
    if (sym === targetSymbol) answers.push(idx);
  });
  return {
    size: cols,
    cols,
    cells: Array.from({ length: total }, (_, i) => i),
    symbols,
    targetSymbol,
    answers,
    prompt: "",
  };
}

/**
 * Checks a player's choice array against expected answers, supporting both
 * order-sensitive (Schulte, Spatial Trail) and set-equality (Pattern, Pairs) tasks.
 */
export function gradeChoice(
  choice: number[],
  answers: number[],
  ordered = false,
): boolean {
  if (!Array.isArray(choice) || choice.length !== answers.length) return false;
  if (ordered) return answers.every((v, i) => choice[i] === v);
  if (new Set(choice).size !== answers.length) return false;
  return answers.every((v) => choice.includes(v));
}

/**
 * Computes a Skillz-inspired 1–5 star rating from accuracy and optional avg pace.
 * Returns 0 if zero questions were answered correctly.
 */
export function starRating(
  correct: number,
  total: number,
  elapsedMs = 0,
): number {
  if (total <= 0 || correct <= 0) return 0;
  const ratio = correct / total;
  const avgSec = elapsedMs > 0 ? elapsedMs / 1000 / total : 99;
  if (ratio >= 1 && avgSec <= 7) return 5;
  if (ratio >= 0.95) return 5;
  if (ratio >= 0.8) return 4;
  if (ratio >= 0.6) return 3;
  if (ratio >= 0.4) return 2;
  return 1;
}

export function renderStars(stars: number, max = 5): string {
  const s = Math.max(0, Math.min(max, Math.round(stars)));
  return `<span class="bf-stars" aria-label="${s} / ${max}">${"★".repeat(s)}${"☆".repeat(max - s)}</span>`;
}
