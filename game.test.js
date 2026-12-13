import test from "node:test";
import assert from "node:assert/strict";
import {
  DISCIPLINES,
  extraQuestion,
  gradeChoice,
  nextLevel,
  question,
  starRating,
} from "./dist/game.js";

test("bounded adaptation", () => {
  for (const [level, score, expected] of [
    [1, 0, 1],
    [10, 5, 10],
    [2, 4, 3],
    [3, 3, 3],
    [3, 2, 2],
  ])
    assert.equal(nextLevel(level, score), expected);
});

test("unique, solvable prompts for original 5 games", () => {
  for (let i = 0; i < 60; i++)
    for (let level = 1; level <= 10; level++)
      for (let game = 0; game < 5; game++) {
        const q = question(game, level);
        assert.equal(new Set(q.cells).size, q.size ** 2);
        assert.equal(new Set(q.answers).size, game === 0 ? level + 2 : 1);
        assert.ok(q.answers.every((a) => q.cells.includes(a)));
        if (game === 2 && level <= 5) {
          const [a, op, b] = q.prompt.split(" ");
          assert.equal(q.answers[0], op === "+" ? +a + +b : +a - +b);
        }
      }
});

test("new 5 cognitive exercises (games 7..11) are valid across all 10 levels", () => {
  assert.equal(DISCIPLINES.length, 12);
  for (let level = 1; level <= 10; level++) {
    // 7: Schulte Grid
    const schulte = extraQuestion(7, level);
    assert.equal(schulte.numbers.length, schulte.size ** 2);
    assert.equal(new Set(schulte.numbers).size, schulte.size ** 2);
    assert.equal(schulte.answers.length, schulte.size ** 2);
    const seq = schulte.answers.map((idx) => schulte.numbers[idx]);
    assert.equal(seq[0], schulte.dir === 1 ? 1 : schulte.size ** 2);
    assert.equal(seq.at(-1), schulte.dir === 1 ? schulte.size ** 2 : 1);
    assert.equal(gradeChoice(schulte.answers, schulte.answers, true), true);
    assert.equal(
      gradeChoice([...schulte.answers].reverse(), schulte.answers, true),
      false,
    );

    // 8: Spatial Trail (Corsi)
    const trail = extraQuestion(8, level);
    assert.equal(trail.path.length, trail.answers.length);
    assert.equal(new Set(trail.path).size, trail.path.length);
    assert.equal(trail.reverse, level >= 6);
    assert.deepEqual(
      trail.answers,
      level >= 6 ? [...trail.path].reverse() : trail.path,
    );

    // 9: Color Shade
    const shade = extraQuestion(9, level);
    assert.equal(shade.cells.length, shade.size ** 2);
    assert.equal(shade.answers.length, 1);
    assert.equal(shade.answers[0], shade.oddIndex);
    assert.notEqual(shade.baseColor, shade.oddColor);

    // 10: Reflex Go/No-Go
    const reflex = extraQuestion(10, level);
    assert.ok(reflex.answers[0] === 0 || reflex.answers[0] === 1);
    assert.equal(reflex.answers[0], reflex.go ? 1 : 0);

    // 11: Memory Pairs
    const pairs = extraQuestion(11, level);
    assert.equal(pairs.symbols.length % 2, 0);
    assert.equal(pairs.answers.length, 2);
    assert.notEqual(pairs.answers[0], pairs.answers[1]);
    assert.equal(pairs.symbols[pairs.answers[0]], pairs.targetSymbol);
    assert.equal(pairs.symbols[pairs.answers[1]], pairs.targetSymbol);
    assert.equal(
      gradeChoice([pairs.answers[1], pairs.answers[0]], pairs.answers, false),
      true,
    );
  }
});

test("starRating maps accuracy and pace to 0..5 stars", () => {
  assert.equal(starRating(0, 5, 10000), 0);
  assert.equal(starRating(2, 5, 20000), 2);
  assert.equal(starRating(3, 5, 20000), 3);
  assert.equal(starRating(4, 5, 20000), 4);
  assert.equal(starRating(5, 5, 15000), 5);
});
