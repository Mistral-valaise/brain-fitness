import test from "node:test";
import assert from "node:assert/strict";
import http from "node:http";
import { readFileSync } from "node:fs";
import { spawn } from "node:child_process";
import { setTimeout as delay } from "node:timers/promises";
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

test("ROOM-06: authenticated polls keep idle SSE players present, not the stream itself", () => {
  const { eng, host, join, call, advance } = setup();
  const guest = join("Ben");
  const stopHostA = eng.subscribe(host.code, host.token, () => {});
  const stopHostB = eng.subscribe(host.code, host.token, () => {});
  const stopGuest = eng.subscribe(guest.code, guest.token, () => {});
  // Both seats survive several presence windows with only periodic browser polls.
  for (let i = 0; i < 7; i++) {
    advance(30_000);
    assert.equal(call(host, "poll").players.length, 2);
    assert.equal(call(guest, "poll").players.length, 2);
  }
  stopHostA();
  // Closing one tab cannot expire another tab which still sends polls.
  for (let i = 0; i < 4; i++) {
    advance(30_000);
    assert.equal(call(host, "poll").selfId, host.selfId);
    assert.equal(call(guest, "poll").selfId, guest.selfId);
  }
  // An open but half-dead stream must not make a client immortal.
  advance(89_999);
  assert.equal(call(host, "poll").players.length, 2);
  advance(1);
  assert.equal(call(host, "poll").players.length, 1);
  assert.equal(call(guest, "resume").error, "gone");
  stopGuest();
  stopHostB();
  advance(89_999);
  // Reload within the 90-second grace from last accepted poll.
  assert.equal(call(host, "resume").selfId, host.selfId);
  advance(90_000);
  assert.equal(call(host, "resume").error, "gone");
});

test("ROOM-06: periodic presence never extends the absolute room TTL", () => {
  const { eng, host, call, advance } = setup();
  const stop = eng.subscribe(host.code, host.token, () => {});
  for (let i = 0; i < 119; i++) {
    advance(30_000);
    assert.equal(call(host, "poll").code, host.code);
  }
  advance(30_000);
  assert.equal(call(host, "poll").error, "gone");
  stop();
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

test("AC-BF-01: active room completes full gameplay and SSE snapshots under drain with zero forced disconnects", () => {
  const { eng, host, join, call, advance } = setup({
    playlist: [2],
    difficulty: "easy",
    questionsPerGame: 5,
  });
  const guest = join("Leo");
  const hostPushes = [];
  const guestPushes = [];
  const unsubHost = eng.subscribe(host.code, host.token, (snap) => hostPushes.push(snap));
  const unsubGuest = eng.subscribe(host.code, guest.token, (snap) => guestPushes.push(snap));

  let a = call(host, "start");
  advance(3000);
  a = call(a, "poll");
  let b = call(guest, "poll");
  assert.equal(a.phase, "playing");

  // Trigger drain mid-game
  const locked = eng.lockDrain({ ttlMs: 300_000, reason: "rollout-active" });
  assert.equal(locked.draining, true);
  assert.equal(locked.activeRooms, 1);
  assert.equal(locked.safeToRollout, false);

  // New rooms are rejected atomically while active room keeps playing
  assert.deepEqual(
    eng.handle({ action: "create", name: "BlockedPlayer", avatar: AVATAR_A }),
    { error: "draining" },
  );

  // Complete all 5 turns under drain with zero forced disconnects
  const stA = { history: [], marks: [], path: [], symbols: [] };
  const stB = { history: [], marks: [], path: [], symbols: [] };
  let turns = 0;
  while (a.task) {
    assert.deepEqual(a.task, b.task);
    const choiceA = solveTask(2, a.task, stA);
    const choiceB = solveTask(2, b.task, stB);
    turns++;
    advance(120);
    a = call(a, "answer", { choice: choiceA });
    assert.equal(a.error, undefined);
    advance(40);
    b = call(b, "answer", { choice: choiceB });
    assert.equal(b.error, undefined);
  }
  assert.equal(turns, 5);
  assert.equal(b.phase, "results");
  assert.equal(b.players[0].correct, 5);
  assert.ok(hostPushes.length >= 6);
  assert.ok(guestPushes.length >= 6);

  unsubHost();
  unsubGuest();

  // Explicit leave transitions safeToRollout to true
  assert.equal(call(a, "leave").left, true);
  assert.equal(eng.drainStatus().safeToRollout, false);
  assert.equal(call(b, "leave").left, true);
  assert.equal(eng.drainStatus().activeRooms, 0);
  assert.equal(eng.drainStatus().safeToRollout, true);
});

test("AC-BF-03: active participant reconnects via resume during drain while unknown or expired room returns gone", () => {
  const { eng, host, join, call, advance } = setup({
    playlist: [2],
    difficulty: "easy",
    questionsPerGame: 5,
  });
  const guest = join("Nora");
  call(host, "start");
  advance(3000);

  eng.lockDrain({ ttlMs: 300_000, reason: "reconnect-check" });

  // Active participant drops and reconnects within 90s presence window
  advance(45_000);
  const resumed = eng.handle({ action: "resume", code: host.code, token: guest.token });
  assert.equal(resumed.error, undefined);
  assert.equal(resumed.code, host.code);
  assert.equal(resumed.selfId, guest.selfId);
  assert.equal(resumed.phase, "playing");

  // Unknown room or invalid token during drain returns gone
  assert.deepEqual(
    eng.handle({ action: "resume", code: "ZZZZ99", token: guest.token }),
    { error: "gone" },
  );
  assert.deepEqual(
    eng.handle({ action: "resume", code: host.code, token: "invalid-token" }),
    { error: "gone" },
  );

  // Room expires past 90s presence timeout -> resume returns gone and drain reaches safeToRollout
  advance(90_001);
  assert.deepEqual(
    eng.handle({ action: "resume", code: host.code, token: guest.token }),
    { error: "gone" },
  );
  const status = eng.drainStatus();
  assert.equal(status.draining, true);
  assert.equal(status.activeRooms, 0);
  assert.equal(status.safeToRollout, true);
});

test("AC-BF-06: server drain TTL timeout unlock and explicit operator abort unlock prevent deadlock", () => {
  let clock = 10_000;
  const eng = engine(question, () => clock);

  const stalled = eng.handle({ action: "create", name: "StalledHost", avatar: AVATAR_A });
  assert.ok(stalled.code && stalled.token);

  // Lock with 30s TTL while room stays alive by polling
  const locked = eng.lockDrain({ ttlMs: 30_000, reason: "ttl-check" });
  assert.equal(locked.draining, true);
  assert.equal(locked.lockExpiresAt, 40_000);
  assert.equal(locked.safeToRollout, false);

  // Room keeps polling so it does not idle-expire
  clock += 20_000;
  assert.equal(
    eng.handle({ action: "poll", code: stalled.code, token: stalled.token }).code,
    stalled.code,
  );
  assert.equal(eng.drainStatus().draining, true);

  // Advance past drain TTL -> auto-unlocks so new rooms are not deadlocked
  clock += 10_001;
  const afterTtl = eng.drainStatus();
  assert.equal(afterTtl.draining, false);
  assert.equal(afterTtl.lockExpiresAt, null);
  assert.equal(afterTtl.safeToRollout, false);
  const createdAfterTtl = eng.handle({ action: "create", name: "FreshHost", avatar: AVATAR_B });
  assert.ok(createdAfterTtl.code);

  // Explicit operator abort unlock immediately unblocks admission
  eng.lockDrain({ ttlMs: 1_800_000, reason: "operator-abort" });
  assert.equal(eng.handle({ action: "create", name: "BlockedNow", avatar: AVATAR_A }).error, "draining");
  const aborted = eng.unlockDrain();
  assert.equal(aborted.draining, false);
  assert.equal(aborted.reason, "");
  assert.equal(aborted.lockExpiresAt, null);
  assert.ok(eng.handle({ action: "create", name: "Unblocked", avatar: AVATAR_A }).code);

  // TTL bounds are clamped (min 1s, max 30m)
  assert.equal(eng.lockDrain({ ttlMs: 500 }).lockExpiresAt - clock, 1_000);
  assert.equal(eng.lockDrain({ ttlMs: 9_999_999 }).lockExpiresAt - clock, 1_800_000);
});

function listenRandom(server) {
  return new Promise((resolve) => {
    server.listen(0, "127.0.0.1", () => resolve(server.address().port));
  });
}

test("SEC-02: default observed listener is metrics-only and invalid drain configuration fails closed", { timeout: 15_000 }, async () => {
  const reserve = async () => {
    const server = http.createServer();
    const port = await listenRandom(server);
    return { server, port };
  };
  const app = await reserve();
  const metrics = await reserve();
  await Promise.all([app, metrics].map(({server}) => new Promise(resolve => server.close(resolve))));
  const baseEnv = {
    ...process.env, WEB_ROOT: "dist", PORT: String(app.port), METRICS_PORT: String(metrics.port),
    TELEMETRY: "on", DRAIN_CONTROL: "", DRAIN_TOKEN: "",
  };
  const child = spawn("node", ["deploy/obs/server.mjs"], { env: baseEnv, stdio: "ignore" });
  try {
    let ready = false;
    for (let i = 0; i < 80; i++) {
      try {
        const response = await fetch(`http://127.0.0.1:${metrics.port}/metrics`, { signal: AbortSignal.timeout(1000) });
        if (response.ok) { assert.match(await response.text(), /bf_drain_active 0/); ready = true; break; }
      } catch {}
      await delay(50);
    }
    assert.equal(ready, true, "metrics must remain available");
    for (const [path, method] of [["/internal/drain", "GET"], ["/internal/drain/lock", "POST"], ["/internal/drain/unlock", "POST"]]) {
      assert.equal((await fetch(`http://127.0.0.1:${metrics.port}${path}`, { method })).status, 404);
    }
  } finally {
    if (child.exitCode === null && child.signalCode === null) {
      const exited = new Promise(resolve => child.once("close", resolve));
      child.kill("SIGTERM");
      await exited;
    }
  }
  const invalid = spawn("node", ["deploy/obs/server.mjs"], {
    env: { ...baseEnv, DRAIN_CONTROL: "on", DRAIN_TOKEN: "short" }, stdio: "ignore",
  });
  assert.equal(await new Promise(resolve => invalid.once("close", resolve)), 1);
});

test("AC-BF-07: zero-PII audit of draining HTTP responses, drain status, metrics, OTLP traces and logs", async () => {
  const spans = [];
  const logs = [];
  const collector = http.createServer((req, res) => {
    const chunks = [];
    req.on("data", (c) => chunks.push(c));
    req.on("end", () => {
      try {
        const body = JSON.parse(Buffer.concat(chunks).toString("utf8"));
        if (req.url === "/v1/traces") spans.push(body);
        else if (req.url === "/v1/logs") logs.push(body);
      } catch {}
      res.writeHead(200, { "content-type": "application/json" }).end("{}");
    });
  });
  const otlpPort = await listenRandom(collector);
  const appPort = 37000 + Math.floor(Math.random() * 1000);
  const metricsPort = appPort + 1;
  const child = spawn("node", ["deploy/obs/server.mjs"], {
    env: {
      ...process.env,
      WEB_ROOT: "dist",
      PORT: String(appPort),
      METRICS_PORT: String(metricsPort),
      TELEMETRY: "on",
      DRAIN_CONTROL: "on",
      DRAIN_TOKEN: "fixture-drain-token-not-a-real-secret-0001",
      OTLP: `http://127.0.0.1:${otlpPort}`,
      DEPLOYMENT_ENVIRONMENT: "test",
    },
    stdio: "ignore",
  });

  try {
    for (let i = 0; i < 40; i++) {
      try {
        const r = await fetch(`http://127.0.0.1:${appPort}/healthz`);
        if (r.ok) break;
      } catch {}
      await delay(50);
    }

    const sentinelHost = "AliceSecretPii";
    const sentinelPass = "UltraSecretPwd88";
    const sentinelBlocked = "BobBlockedPii";

    const createdRes = await fetch(`http://127.0.0.1:${appPort}/room`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        action: "create",
        name: sentinelHost,
        password: sentinelPass,
        avatar: AVATAR_A,
      }),
    });
    assert.equal(createdRes.status, 200);
    const created = await createdRes.json();

    // Public port must hide internal drain endpoints
    for (const p of ["/internal/drain", "/internal/drain/lock", "/internal/drain/unlock"]) {
      const r = await fetch(`http://127.0.0.1:${appPort}${p}`);
      assert.equal(r.status, 404);
    }

    // SEC-02: rejected requests do not drain or unlock rooms.
    const auth = { authorization: "Bearer fixture-drain-token-not-a-real-secret-0001" };
    for (const [path, method] of [["/internal/drain", "GET"], ["/internal/drain/lock", "POST"], ["/internal/drain/unlock", "POST"]]) {
      for (const headers of [{}, { authorization: "Bearer invalid" }]) {
        const rejected = await fetch(`http://127.0.0.1:${metricsPort}${path}`, { method, headers });
        assert.equal(rejected.status, 401);
      }
    }
    assert.equal((await (await fetch(`http://127.0.0.1:${metricsPort}/internal/drain`, { headers: auth })).json()).draining, false);
    // Lock drain on internal port
    const lockRes = await fetch(`http://127.0.0.1:${metricsPort}/internal/drain/lock`, {
      method: "POST",
      headers: { "content-type": "application/json", ...auth },
      body: JSON.stringify({ ttlMs: 60_000, reason: "privacy-audit" }),
    });
    assert.equal(lockRes.status, 200);
    const lockBody = await lockRes.json();
    const rejectedUnlock = await fetch(`http://127.0.0.1:${metricsPort}/internal/drain/unlock`, { method: "POST" });
    assert.equal(rejectedUnlock.status, 401);
    assert.equal((await (await fetch(`http://127.0.0.1:${metricsPort}/internal/drain`, { headers: auth })).json()).draining, true);

    // Attempt new room creation while draining -> constant-shape 503 + Retry-After: 30
    const blockedRes = await fetch(`http://127.0.0.1:${appPort}/room`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        action: "create",
        name: sentinelBlocked,
        password: "BlockedPassword99",
        avatar: AVATAR_B,
      }),
    });
    assert.equal(blockedRes.status, 503);
    assert.equal(blockedRes.headers.get("retry-after"), "30");
    const blockedBody = await blockedRes.json();
    assert.deepEqual(blockedBody, { error: "draining" });

    const statusBody = await (await fetch(`http://127.0.0.1:${metricsPort}/internal/drain`, { headers: auth })).json();
    const metricsText = await (await fetch(`http://127.0.0.1:${metricsPort}/metrics`)).text();
    assert.match(metricsText, /bf_drain_active 1/);

    await delay(250);

    const combined = JSON.stringify({ lockBody, statusBody, blockedBody, metricsText, spans, logs });
    for (const secret of [
      sentinelHost,
      sentinelPass,
      sentinelBlocked,
      "BlockedPassword99",
      "fixture-drain-token-not-a-real-secret-0001",
      created.code,
      created.token,
    ]) {
      assert.equal(combined.includes(secret), false, `PII leaked: ${secret}`);
    }
    assert.equal(JSON.stringify({ spans, logs }).includes("/internal/"), false);
  } finally {
    child.kill("SIGTERM");
    collector.close();
  }
});

function extractDrainHookScript() {
  const raw = readFileSync("deploy/helm/brain-fitness/templates/drain-hook.yaml", "utf8");
  const lines = raw.split(/\r?\n/);
  const start = lines.findIndex((l) => /^\s+- \|$/.test(l));
  assert.notEqual(start, -1, "drain-hook.yaml must contain inline script");
  const body = [];
  let indent = null;
  for (let i = start + 1; i < lines.length; i++) {
    const line = lines[i];
    if (/^\s*resources:/.test(line)) break;
    if (indent === null && line.trim()) indent = line.match(/^(\s*)/)[1].length;
    body.push(indent !== null ? line.slice(indent) : line);
  }
  return body.join("\n");
}

function runDrainHook(script, env) {
  return new Promise((resolve) => {
    const child = spawn("node", ["-e", script], {
      env: { ...process.env, ...env },
      stdio: ["ignore", "pipe", "pipe"],
    });
    let stdout = "";
    let stderr = "";
    child.stdout.on("data", (d) => (stdout += d.toString()));
    child.stderr.on("data", (d) => (stderr += d.toString()));
    child.on("close", (code) => resolve({ code, stdout, stderr }));
  });
}

test("AC-BF-10: PreSync drain-hook requires safeToRollout, activeRooms === 0, and remaining lock margin (fail-closed)", async () => {
  const script = extractDrainHookScript();

  const runScenario = async (handler, extraEnv = {}) => {
    let unlocked = false;
    const srv = http.createServer((req, res) => {
      if (req.headers.authorization !== "Bearer fixture-drain-token-not-a-real-secret-0001") { res.writeHead(401).end(); return; }
      if (req.url === "/internal/drain/unlock" && req.method === "POST") {
        unlocked = true;
        res.writeHead(200, { "content-type": "application/json" }).end(JSON.stringify({ draining: false }));
        return;
      }
      handler(req, res);
    });
    const port = await listenRandom(srv);
    try {
      const result = await runDrainHook(script, {
        DRAIN_BASE_URL: `http://127.0.0.1:${port}`,
        DRAIN_TOKEN: "fixture-drain-token-not-a-real-secret-0001",
        DRAIN_TIMEOUT_SEC: "10",
        DRAIN_POLL_SEC: "1",
        DRAIN_MIN_MARGIN_SEC: "60",
        ...extraEnv,
      });
      return { ...result, unlocked };
    } finally {
      srv.close();
    }
  };

  // 1. Safe with sufficient lock margin -> exits 0, does not unlock
  const safe = await runScenario((req, res) => {
    const now = Date.now();
    res.writeHead(200, { "content-type": "application/json" }).end(
      JSON.stringify({
        draining: req.method === "POST",
        activeRooms: 0,
        safeToRollout: req.method === "POST",
        lockExpiresAt: req.method === "POST" ? now + 120_000 : null,
      }),
    );
  });
  assert.equal(safe.code, 0, safe.stderr);
  assert.equal(safe.unlocked, false);
  assert.match(safe.stdout, /"outcome":"safe"/);

  // 2. Lock expiry between final poll and replacement (remaining margin < 60s) -> fails closed and unlocks
  let polls = 0;
  const expiring = await runScenario((req, res) => {
    const now = Date.now();
    if (req.url === "/internal/drain/lock") {
      res.writeHead(200, { "content-type": "application/json" }).end(
        JSON.stringify({
          draining: true,
          activeRooms: 1,
          safeToRollout: false,
          lockExpiresAt: now + 120_000,
        }),
      );
      return;
    }
    polls++;
    if (polls === 1) {
      res.writeHead(200, { "content-type": "application/json" }).end(
        JSON.stringify({ draining: false, activeRooms: 1, safeToRollout: false, lockExpiresAt: null }),
      );
      return;
    }
    // Second GET poll: room cleared, safeToRollout=true, BUT lock expires in only 5s (< 60s margin)
    res.writeHead(200, { "content-type": "application/json" }).end(
      JSON.stringify({
        draining: true,
        activeRooms: 0,
        safeToRollout: true,
        lockExpiresAt: now + 5_000,
      }),
    );
  });
  assert.notEqual(expiring.code, 0);
  assert.equal(expiring.unlocked, true);
  assert.match(expiring.stderr, /"outcome":"expired"/);

  // 3. Unknown/inconsistent payload (safeToRollout=true while activeRooms=1) -> fails closed and unlocks
  const inconsistent = await runScenario((req, res) => {
    const now = Date.now();
    res.writeHead(200, { "content-type": "application/json" }).end(
      JSON.stringify({
        draining: req.method === "POST",
        activeRooms: 1,
        safeToRollout: req.method === "POST",
        lockExpiresAt: req.method === "POST" ? now + 120_000 : null,
      }),
    );
  });
  assert.notEqual(inconsistent.code, 0);
  assert.equal(inconsistent.unlocked, true);

  // 4. Unreachable / HTTP 500 -> fails closed
  const broken = await runScenario((_req, res) => {
    res.writeHead(500).end("error");
  });
  assert.notEqual(broken.code, 0);
  assert.match(broken.stderr, /"outcome":"unknown"/);
});
