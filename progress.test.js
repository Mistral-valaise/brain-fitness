import test from "node:test";
import assert from "node:assert/strict";
import { complete, streak, localDay } from "./dist/progress.js";
test("daily repeats, grace until midnight, records survive a skipped day", () => {
  let h = { days: [], best: 0, longest: 0 };
  for (const [d, n] of [
    [4, 11],
    [4, 15],
    [5, 7],
    [6, 9],
  ])
    h = complete(h, n, d);
  assert.equal(streak(h.days, 7), 3);
  assert.equal(streak(h.days, 8), 0);
  h = complete(h, 10, 8);
  assert.deepEqual(h, { days: [4, 5, 6, 8], best: 15, longest: 3 });
  assert.equal(streak(h.days, 8), 1);
});
test("local dates span DST", () => {
  assert.equal(
    localDay(new Date(2026, 2, 30)) - localDay(new Date(2026, 2, 29)),
    1,
  );
});
