import {
  DISCIPLINES,
  extraQuestion,
  gradeChoice,
  starRating,
  type ExtraPrompt,
} from "./games-extra.js";

export { DISCIPLINES, extraQuestion, gradeChoice, starRating };

export const nextLevel = (level: number, score: number) =>
  Math.max(1, Math.min(10, level + (score >= 4 ? 1 : score <= 2 ? -1 : 0)));

const rand = (n: number) => Math.floor(Math.random() * n);

function shuffle(values: number[]) {
  for (let i = values.length - 1; i > 0; i--) {
    const j = rand(i + 1);
    [values[i], values[j]] = [values[j], values[i]];
  }
  return values;
}

export type Prompt = {
  size: number;
  answers: number[];
  cells: number[];
  prompt: string;
} & Partial<ExtraPrompt>;

export function question(game: number, level: number): Prompt {
  if (game >= 7 && game <= 11) return extraQuestion(game, level);
  const size = level < 3 ? 3 : level < 6 ? 4 : level < 9 ? 5 : 6;
  const cells = Array.from({ length: size ** 2 }, (_, i) => i);
  if (game === 0)
    return {
      size,
      answers: shuffle([...cells]).slice(0, level + 2),
      cells,
      prompt: "",
    };
  if (game === 1)
    return {
      size: Math.min(8, level + 2),
      answers: [rand(Math.min(8, level + 2) ** 2)],
      cells: Array.from({ length: Math.min(8, level + 2) ** 2 }, (_, i) => i),
      prompt: "",
    };
  const a = 2 + rand(level * 6),
    b = 2 + rand(level * 4),
    c = 1 + rand(level * 8);
  if (game === 3) {
    const sequence = [a];
    for (let i = 1; i <= 5; i++) {
      const delta =
        level <= 3
          ? b
          : level <= 6
            ? b + i * c
            : i % 2
              ? b + i * level
              : c + i * level;
      sequence.push(sequence[i - 1] + delta);
    }
    const answer = sequence.pop()!;
    return choices(sequence.join(" · ") + " · ?", answer, level);
  }
  if (game === 4) {
    if (level < 4) return choices(a + " + ? = " + (a + b), b, level);
    if (level < 7) return choices(a + " × ? = " + a * b, b, level);
    return choices("(? + " + a + ") × " + b + " = " + (a + c) * b, c, level);
  }
  if (level > 5) return choices(a + " × " + b + " + " + c, a * b + c, level);
  const x = 1 + rand(level ** 2 * 9),
    y = 1 + rand(level ** 2 * 8);
  return rand(2)
    ? choices(Math.max(x, y) + " − " + Math.min(x, y), Math.abs(x - y), level)
    : choices(x + " + " + y, x + y, level);
}

function choices(prompt: string, result: number, level: number): Prompt {
  const count = level >= 7 ? 9 : 4;
  const start = Math.max(0, result - rand(count));
  return {
    size: Math.sqrt(count),
    answers: [result],
    cells: shuffle(Array.from({ length: count }, (_, i) => start + i)),
    prompt,
  };
}
