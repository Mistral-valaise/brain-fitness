import test from "node:test";
import assert from "node:assert/strict";
import { question, nextLevel } from "./dist/game.js";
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
test("unique, solvable prompts", () => {
  for (let i = 0; i < 100; i++)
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
