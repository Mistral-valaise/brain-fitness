import test from "node:test";
import assert from "node:assert/strict";
import { breathing } from "./dist/lab.js";
test("4-7-8 skips rest and counts cycles precisely", () => {
  const values = [4, 7, 8, 0, 2];
  assert.equal(breathing(values, 4).phase, 1);
  assert.equal(breathing(values, 11).phase, 2);
  assert.equal(breathing(values, 19).cycle, 1);
  assert.equal(breathing(values, 38), null);
  assert.equal(breathing([4, 4, 4, 4, 1], 13).phase, 3);
  assert.equal(breathing([1, 0, 1, 0, 1], 1).phase, 2);
});
