import test from "node:test";
import assert from "node:assert/strict";
import { engine } from "./deploy/obs/rooms.mjs";
import { question } from "./dist/game.js";

const AVATAR_A = { body: 1, eyes: 2, mouth: 3, accessory: 4 };
const AVATAR_B = { body: 5, eyes: 1, mouth: 0, accessory: 2 };

function setup(settings = { playlist: [2], questionsPerGame: 5 }) {
  let now = 1000;
  const events = [];
  const eng = engine(question, () => now, {
    onEvent: (name, detail) => events.push({ name, detail }),
  });
  const host = eng.handle({
    action: "create",
    name: "Lucía",
    avatar: AVATAR_A,
    settings,
  });
  const { code } = host;
  const call = (player, action, data = {}) =>
    eng.handle({
      code,
      token: player.token,
      action,
      run: player.run,
      step: player.step,
      sessionIndex: player.sessionIndex,
      ...data,
    });
  const join = (name, extra = {}) =>
    eng.handle({ code, name, action: "join", avatar: AVATAR_B, ...extra });
  return { eng, host, join, call, advance: (n) => (now += n), events };
}

function solveTask(game, q, state) {
  if (q.warm) {
    if (q.marks) state.marks = q.marks;
    if (q.path) state.path = q.path;
    if (q.symbols) state.symbols = q.symbols;
    if (q.letter !== undefined) state.history.push(q.letter);
    return [];
  }
  if (game === 0) return state.marks;
  if (game === 1) return [q.arrows.indexOf(q.target)];
  if (game === 2) {
    const [x, op, y, , z] = q.prompt.split(" ");
    return [op === "+" ? +x + +y : op === "−" ? +x - +y : +x * +y + Number(z)];
  }
  if (game === 3) {
    const seq = q.prompt.split(" · ").slice(0, 5).map(Number);
    const d1 = seq[1] - seq[0];
    const d2 = seq[2] - seq[1];
    const d3 = seq[3] - seq[2];
    const d4 = seq[4] - seq[3];
    if (d1 === d2 && d2 === d3) return [seq[4] + d1];
    if (d2 - d1 === d3 - d2) return [seq[4] + (d4 + (d4 - d3))];
    // Alternating pattern (level >= 7)
    const step = (d4 - d2) / 2;
    return [seq[4] + d3 + step];
  }
  if (game === 4) {
    const [x, y, z] = q.prompt.match(/\d+/g).map(Number);
    if (q.prompt.includes("(?")) return [z / y - x];
    if (q.prompt.includes("×")) return [y / x];
    return [y - x];
  }
  if (game === 5) {
    const same = Number(q.letter === state.history.at(-q.level));
    state.history.push(q.letter);
    return [same];
  }
  if (game === 6) return [q.color];
  if (game === 7) {
    const total = q.numbers.length;
    return Array.from({ length: total }, (_, i) =>
      q.numbers.indexOf(q.dir === 1 ? i + 1 : total - i),
    );
  }
  if (game === 8) return q.reverse ? [...state.path].reverse() : [...state.path];
  if (game === 9) return [q.oddIndex];
  if (game === 10) return [q.go ? 1 : 0];
  if (game === 11) {
    const res = [];
    state.symbols.forEach((s, i) => {
      if (s === q.targetSymbol) res.push(i);
    });
    return res;
  }
  return [0];
}

test("room codes, limits, password, lock, spectators, kick, host transfer and reconnect", () => {
  const { eng, host, join, call, advance } = setup();
  assert.match(host.code, /^[A-Z2-9]{6}$/);
  assert.equal(call(host, "start").error, "invalid"); // needs >=2 players
  assert.equal(join("lucía").error, "name");
  assert.equal(join("<bad>").error, "name");
  assert.equal(call({ token: "wrong" }, "poll").error, "gone");

  // Password protection
  let h = call(host, "password", { password: "secret" });
  assert.equal(h.settings.hasPassword, true);
  assert.equal(JSON.stringify(h).includes("secret"), false);
  assert.equal(join("Ben").error, "password");
  assert.equal(join("Ben", { password: "wrong" }).error, "password");
  const guest = join("Ben", { password: "secret" });
  assert.equal(guest.players.length, 2);
  assert.equal(JSON.stringify(guest).includes(host.token), false);

  // Lock room
  call(host, "settings", { settings: { ...host.settings, locked: true } });
  assert.equal(join("LockedOut", { password: "secret" }).error, "locked");
  call(host, "settings", { settings: { ...host.settings, locked: false } });

  // Spectator toggle prevents starting with only 1 active player
  call(guest, "role", { role: "spectator" });
  assert.equal(call(host, "start").error, "invalid");
  call(guest, "role", { role: "player" });

  // Reconnect via resume
  const resumed = eng.handle({ action: "resume", code: host.code, token: guest.token });
  assert.equal(resumed.selfId, guest.selfId);

  // Kick player
  const extra = join("Cara", { password: "secret" });
  assert.equal(call(guest, "kick", { targetId: extra.selfId }).error, "invalid");
  const afterKick = call(host, "kick", { targetId: extra.selfId });
  assert.equal(afterKick.players.length, 2);
  assert.equal(call(extra, "poll").error, "gone");

  // Host departure transfers host to earliest remaining participant
  call(host, "leave");
  assert.equal(call(guest, "poll").host, true);

  // Presence expiry
  advance(90001);
  assert.equal(call(guest, "poll").error, "gone");
});

for (let game = 0; game < 12; game++) {
  test("shared tasks & server grading across discipline " + game, () => {
    const { host, join, call, advance } = setup({
      playlist: [game],
      difficulty: "easy",
      questionsPerGame: 5,
    });
    const guest = join("Alex");
    let a = call(host, "start");
    assert.equal(a.phase, "countdown");
    assert.equal(a.task, null);
    assert.equal(call(a, "answer", { choice: [1] }).error, "stale");
    assert.equal(join("Late").error, "full");
    advance(3000);
    a = call(host, "poll");
    let b = call(guest, "poll");
    assert.equal(a.phase, "playing");
    const stA = { history: [], marks: [], path: [], symbols: [] };
    const stB = { history: [], marks: [], path: [], symbols: [] };
    let graded = 0;
    while (a.task) {
      assert.deepEqual(a.task, b.task);
      assert.ok(!("answers" in a.task));
      const choiceA = solveTask(game, a.task, stA);
      const choiceB = solveTask(game, b.task, stB);
      if (!a.task.warm) graded++;
      const old = a;
      advance(80);
      a = call(a, "answer", { choice: choiceA });
      assert.equal(call(old, "answer", { choice: choiceA }).error, "stale");
      advance(20);
      b = call(b, "answer", { choice: choiceB });
    }
    assert.equal(graded, 5);
    assert.equal(b.phase, "results");
    assert.equal(b.players[0].correct, 5);
    assert.equal(b.players[0].name, "Lucía"); // faster earns higher points
    assert.equal(call(a, "again").phase, "lobby");
  });
}

test("multi-game playlist session flow, intermission, SSE push and podium scores", () => {
  const { eng, host, join, call, advance, events } = setup({
    playlist: [6, 9, 10],
    difficulty: "medium",
    questionsPerGame: 5,
    scoring: "points",
  });
  const guest = join("Zoé");

  const pushed = [];
  const unsub = eng.subscribe(host.code, guest.token, (snap) => pushed.push(snap));
  assert.ok(pushed.length >= 1);

  let a = call(host, "start");
  let b = call(guest, "poll");

  for (let sIdx = 0; sIdx < 3; sIdx++) {
    assert.equal(a.sessionIndex, sIdx);
    advance(3000);
    a = call(a, "poll");
    b = call(b, "poll");
    const g = a.game;
    const stA = { history: [] };
    const stB = { history: [] };
    while (a.task) {
      const ca = solveTask(g, a.task, stA);
      const cb = solveTask(g, b.task, stB);
      advance(100);
      a = call(a, "answer", { choice: ca });
      // Guest misses one question in game 2 so Lucía clearly wins
      const wrongB = sIdx === 1 && b.step === 0 ? [(cb[0] + 1) % 4] : cb;
      advance(100);
      b = call(b, "answer", { choice: wrongB });
    }
    if (sIdx < 2) {
      assert.equal(b.phase, "intermission");
      // Host can skip intermission on first break; second break auto-advances after 8s
      if (sIdx === 0) {
        a = call(a, "next_session");
      } else {
        advance(8000);
        eng.tick();
        a = call(a, "poll");
      }
    }
  }

  assert.equal(b.phase, "results");
  assert.equal(b.players[0].name, "Lucía");
  assert.equal(b.players[0].correct, 15);
  assert.equal(b.players[0].sessionScores.length, 3);
  assert.ok(b.players[0].points > b.players[1].points);
  assert.equal(events.some((e) => e.name === "session_complete" && e.detail.mode === "playlist"), true);
  assert.ok(pushed.length > 5);
  unsub();
});

test("GAME-01/02/04: drain lock blocks new rooms atomically while preserving active rooms, reconnects, explicit leave and 90s cleanup", () => {
  let clock = 50_000;
  const eng = engine(question, () => clock);

  // Idle drain is immediately safe
  const idleLock = eng.lockDrain({ ttlMs: 60_000, reason: "test-idle" });
  assert.equal(idleLock.draining, true);
  assert.equal(idleLock.safeToRollout, true);
  assert.equal(eng.handle({ action: "create", name: "Blocked", avatar: 0 }).error, "draining");

  // Unlocking restores room creation immediately
  const unlocked = eng.unlockDrain();
  assert.equal(unlocked.draining, false);
  assert.equal(unlocked.safeToRollout, false);

  // Create active room with two players
  const host = eng.handle({ action: "create", name: "Mila", avatar: 1, game: 2 });
  assert.ok(host.code && host.token);
  const guest = eng.handle({ action: "join", code: host.code, name: "Leo", avatar: 2 });
  assert.ok(guest.token);

  // Lock drain while room is active
  const locked = eng.lockDrain({ reason: "argocd-presync" });
  assert.equal(locked.draining, true);
  assert.equal(locked.activeRooms, 1);
  assert.equal(locked.safeToRollout, false);

  // Race: creating a new room fails atomically
  assert.equal(eng.handle({ action: "create", name: "NewHost", avatar: 3 }).error, "draining");

  // Existing players can still update settings, start, resume within 90s, and explicitly leave
  const resumed = eng.handle({ action: "resume", code: host.code, token: guest.token });
  assert.equal(resumed.code, host.code);
  const updated = eng.handle({ action: "settings", code: host.code, token: host.token, settings: { difficulty: "easy" } });
  assert.equal(updated.settings.difficulty, "easy");

  // Guest leaves explicitly; room still active with host
  assert.equal(eng.handle({ action: "leave", code: host.code, token: guest.token }).left, true);
  assert.equal(eng.drainStatus().safeToRollout, false);

  // Host leaves explicitly -> room deleted -> safeToRollout flips true
  assert.equal(eng.handle({ action: "leave", code: host.code, token: host.token }).left, true);
  assert.equal(eng.drainStatus().activeRooms, 0);
  assert.equal(eng.drainStatus().safeToRollout, true);

  // Verify 90s inactivity cleanup clears abandoned room during drain
  eng.unlockDrain();
  const abandoned = eng.handle({ action: "create", name: "Idle", avatar: 4 });
  assert.ok(abandoned.code);
  eng.lockDrain({ ttlMs: 1_800_000 });
  assert.equal(eng.drainStatus().safeToRollout, false);
  clock += 90_001;
  assert.equal(eng.drainStatus().activeRooms, 0);
  assert.equal(eng.drainStatus().safeToRollout, true);

  // Verify 30-minute lock TTL auto-releases (GAME-04)
  eng.unlockDrain();
  const capped = eng.lockDrain({ ttlMs: 9_999_999 });
  assert.equal(capped.lockExpiresAt - clock, 1_800_000);
  clock += 1_800_001;
  assert.equal(eng.drainStatus().draining, false);
  assert.ok(eng.handle({ action: "create", name: "AfterExpiry", avatar: 0 }).code);
});
