import test from "node:test";
import assert from "node:assert/strict";
import { engine } from "./deploy/obs/rooms.mjs";
import { question } from "./dist/game.js";

function setup(game) {
  let now = 1000;
  const { handle } = engine(question, () => now);
  const create = { action: "create", game, avatar: 1, name: "Lucía" };
  const host = handle(create);
  const { code } = host;
  const call = (player, action, data = {}) =>
    handle({
      code,
      token: player.token,
      action,
      run: player.run,
      step: player.step,
      ...data,
    });
  const join = (name) => handle({ code, name, action: "join", avatar: 2 });
  return { host, join, call, advance: (n) => (now += n) };
}
test("room limits, invitation, identity, authorization and expiry", () => {
  const { host, join, call, advance } = setup(2);
  assert.equal(call(host, "start").error, "invalid");
  assert.equal(join("lucía").error, "name");
  assert.equal(join("<bad>").error, "name");
  assert.equal(call({ token: "wrong" }, "poll").error, "gone");
  const guest = join("Ben");
  assert.equal(JSON.stringify(guest).includes(host.token), false);
  assert.equal(call(guest, "start").error, "invalid");
  for (let i = 0; i < 6; i++) assert.equal(join("P" + i).players.length, i + 3);
  assert.equal(join("full").error, "full");
  call(host, "leave");
  assert.equal(call(guest, "poll").host, true);
  advance(90001);
  assert.equal(call(guest, "poll").error, "gone");
});
for (let game = 0; game < 7; game++)
  test("same start and task, server-scored progression " + game, () => {
    const { host, join, call, advance } = setup(game);
    const guest = join("Alex");
    let a = call(host, "start");
    assert.equal(a.task, null);
    assert.equal(call(a, "answer", { choice: [1] }).error, "stale");
    assert.equal(join("Late").error, "full");
    advance(3000);
    a = call(host, "poll");
    let b = call(guest, "poll");
    let history = [],
      marks = [],
      completed = 0;
    while (a.task) {
      const q = a.task;
      assert.deepEqual(q, b.task);
      assert.ok(!("answers" in q));
      if (q.marks) marks = q.marks;
      let choice = [];
      if (!q.warm) {
        completed++;
        if (game === 0) choice = marks;
        else if (game === 1) choice = [q.arrows.indexOf(q.target)];
        else if (game === 2) {
          const [x, op, y, , z] = q.prompt.split(" ");
          choice = [
            op === "+" ? +x + +y : op === "−" ? x - y : x * y + Number(z),
          ];
        } else if (game === 3) {
          const seq = q.prompt.split(" · ").slice(0, 5).map(Number);
          choice = [
            seq[4] +
              (q.level === 1
                ? seq[1] - seq[0]
                : q.level === 2
                  ? 2 * (seq[4] - seq[3]) - (seq[3] - seq[2])
                  : seq[3] - seq[2] + 16),
          ];
        } else if (game === 4) {
          const [x, y, z] = q.prompt.match(/\d+/g).map(Number);
          choice = [q.level === 1 ? y - x : q.level === 2 ? y / x : z / y - x];
        } else if (game === 5)
          choice = [Number(q.letter === history.at(-q.level))];
        else choice = [q.color];
      }
      history.push(q.letter);
      const old = a;
      advance(100);
      a = call(a, "answer", { choice });
      assert.equal(call(old, "answer", { choice }).error, "stale");
      advance(5);
      b = call(b, "answer", { choice });
      assert.ok(completed <= 15);
    }
    assert.equal(completed, 15);
    assert.equal(b.players[0].level, 3);
    assert.equal(b.players[0].name, host.players[0].name);
    assert.equal(call(a, "again").started, false);
  });
test("four of five advances, accuracy precedes elapsed time, rematch rejects stale turns", () => {
  const { host, join, call, advance } = setup(6);
  const guest = join("Zoé");
  const third = join("Tom");
  const first = call(host, "start");
  advance(3000);
  function play(player, hits) {
    let state = call(player, "poll");
    for (const hit of hits) {
      const color = state.task.color;
      advance(50);
      state = call(state, "answer", {
        choice: [hit ? color : (color + 1) % 4],
      });
    }
    assert.equal(state.task, null);
    return state;
  }
  play(guest, [1, 1, 1, 0, 0]);
  play(third, [1, 1, 1, 1, 0, 0, 0, 0, 0, 0]);
  const last = play(host, [1, 1, 1, 1, 0, 1, 1, 1, 0, 0]);
  assert.deepEqual(
    last.players.map((p) => [p.name, p.level]),
    [
      ["Lucía", 1],
      ["Tom", 1],
      ["Zoé", 0],
    ],
  );
  call(last, "again");
  const next = call(host, "start");
  advance(3000);
  assert.equal(call(first, "answer", { choice: [0] }).error, "stale");
  assert.equal(call(next, "poll").task.turn, 1);
});
