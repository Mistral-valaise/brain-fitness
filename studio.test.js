import test from "node:test";
import assert from "node:assert/strict";
import { slide } from "./dist/studio.js";
import { puzzles } from "./dist/puzzles.js";
test("moves merge once, preserve value and leave input intact", () => {
  const board = [2, 2, 2, 2, 4, 0, 4, 8, 0, 0, 0, 0, 0, 0, 0, 0];
  assert.deepEqual(slide(board, 0).slice(0, 8), [4, 4, 0, 0, 8, 8, 0, 0]);
  assert.deepEqual(slide(board, 2).slice(0, 8), [0, 0, 4, 4, 0, 0, 8, 8]);
  assert.equal(slide(board, 3)[12], 4);
  assert.equal(slide(board, 1)[1], 2);
  assert.equal(board[0], 2);
});
function solutions(board) {
  const i = board.indexOf("0");
  if (i < 0) return [board];
  const seen = new Set();
  for (let j = 0; j < 81; j++)
    if (
      Math.floor(i / 9) === Math.floor(j / 9) ||
      i % 9 === j % 9 ||
      (Math.floor(i / 27) === Math.floor(j / 27) &&
        Math.floor((i % 9) / 3) === Math.floor((j % 9) / 3))
    )
      seen.add(board[j]);
  const out = [];
  for (const n of "123456789")
    if (!seen.has(n)) {
      out.push(...solutions(board.slice(0, i) + n + board.slice(i + 1)));
      if (out.length > 1) break;
    }
  return out;
}
test("every Sudoku has exactly one solution matching the hint key", () => {
  assert.equal(puzzles.flat().length, 15);
  for (const [board, solution] of puzzles.flat())
    assert.deepEqual(solutions(board), [solution]);
});
