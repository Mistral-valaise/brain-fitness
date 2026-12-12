export const nextLevel = (level: number, score: number) =>
  Math.max(1, Math.min(5, level + (score >= 4 ? 1 : score <= 2 ? -1 : 0)));
const rand = (n: number) => Math.floor(Math.random() * n);
function shuffle(values: number[]) {
  for (let i = values.length - 1; i > 0; i--) {
    const j = rand(i + 1);
    [values[i], values[j]] = [values[j], values[i]];
  }
  return values;
}
export function question(game: number, level: number) {
  const size = level < 3 ? 3 : 4;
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
      size: level + 2,
      answers: [rand((level + 2) ** 2)],
      cells: Array.from({ length: (level + 2) ** 2 }, (_, i) => i),
      prompt: "",
    };
  const a = 1 + rand(level ** 2 * 9),
    b = 1 + rand(level ** 2 * 8);
  const minus = rand(2) === 1;
  const result = minus ? Math.abs(a - b) : a + b;
  const prompt = minus
    ? Math.max(a, b) + " − " + Math.min(a, b)
    : a + " + " + b;
  return {
    size: 2,
    answers: [result],
    cells: shuffle([
      result,
      result + 1,
      result + 2 + rand(4),
      result >= 3 ? result - 3 : result + 6,
    ]),
    prompt,
  };
}
