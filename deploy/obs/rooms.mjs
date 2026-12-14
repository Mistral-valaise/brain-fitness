import { randomBytes, scryptSync, timingSafeEqual } from "node:crypto";
import { InMemoryRoomStore } from "./store.mjs";

const CODE_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
const CODE_LENGTH = 6;
const ROOM_TTL_MS = 3_600_000; // 1 hour
const PRESENCE_TIMEOUT_MS = 90_000; // 90 seconds grace period
const MAX_DRAIN_LOCK_MS = 1_800_000; // 30 minutes max lock per rollout attempt
const MIN_DRAIN_LOCK_MS = 1_000;
const COUNTDOWN_MS = 3_000;
const INTERMISSION_MS = 8_000;
const MAX_ROOMS = 100;
const MAX_PLAYERS = 8;
const GAME_COUNT = 12;

const VALID_DIFFICULTIES = new Set(["easy", "medium", "hard", "progressive"]);
const VALID_Q_COUNTS = new Set([5, 8, 10]);
const VALID_SCORING = new Set(["points", "classic"]);
const VALID_NAME = /^[\p{L}\p{M}\p{N} _-]{1,20}$/u;

const AVATAR_BOUNDS = { body: 12, eyes: 8, mouth: 8, accessory: 8 };

const tokenId = () => randomBytes(18).toString("base64url");
const playerId = () => randomBytes(8).toString("base64url");
const randomInt = (n) => Math.floor(Math.random() * n);

function generateRoomCode(store) {
  for (let attempt = 0; attempt < 20; attempt++) {
    const bytes = randomBytes(CODE_LENGTH);
    let code = "";
    for (let i = 0; i < CODE_LENGTH; i++) {
      code += CODE_ALPHABET[bytes[i] % CODE_ALPHABET.length];
    }
    if (!store.has(code)) return code;
  }
  return randomBytes(4).toString("hex").toUpperCase().slice(0, CODE_LENGTH);
}

export function normalizeCode(raw) {
  if (typeof raw !== "string") return "";
  return raw.trim().toUpperCase().replace(/[^A-Z0-9]/g, "");
}

function hashPassword(password) {
  const salt = randomBytes(12).toString("hex");
  const key = scryptSync(password, salt, 24, { N: 1024, r: 8, p: 1 });
  return `${salt}:${key.toString("hex")}`;
}

function verifyPassword(password, stored) {
  if (!stored) return true;
  if (typeof password !== "string" || !password) return false;
  const [salt, hex] = stored.split(":");
  if (!salt || !hex) return false;
  try {
    const derived = scryptSync(password, salt, 24, { N: 1024, r: 8, p: 1 });
    const expected = Buffer.from(hex, "hex");
    return (
      derived.length === expected.length && timingSafeEqual(derived, expected)
    );
  } catch {
    return false;
  }
}

export function normalizeAvatar(input) {
  const wrap = (v, max) =>
    Number.isInteger(v) && v >= 0 && v < max ? v : null;
  if (typeof input === "number") {
    if (!Number.isInteger(input) || input < 0 || input >= 12) return null;
    return {
      body: (input * 2) % AVATAR_BOUNDS.body,
      eyes: input % AVATAR_BOUNDS.eyes,
      mouth: input % AVATAR_BOUNDS.mouth,
      accessory: input % AVATAR_BOUNDS.accessory,
    };
  }
  if (!input || typeof input !== "object") return null;
  const body = wrap(input.body, AVATAR_BOUNDS.body);
  const eyes = wrap(input.eyes, AVATAR_BOUNDS.eyes);
  const mouth = wrap(input.mouth, AVATAR_BOUNDS.mouth);
  const accessory = wrap(input.accessory, AVATAR_BOUNDS.accessory);
  if (body === null || eyes === null || mouth === null || accessory === null)
    return null;
  return { body, eyes, mouth, accessory };
}

function validGameId(g) {
  return Number.isInteger(g) && g >= 0 && g < GAME_COUNT;
}

function normalizeSettings(input, current) {
  const base = current || {
    playlist: [2, 7, 9],
    difficulty: "progressive",
    questionsPerGame: 5,
    scoring: "points",
    maxPlayers: 8,
    locked: false,
  };
  if (!input || typeof input !== "object") return { ok: true, settings: base };

  let playlist = base.playlist;
  if (Array.isArray(input.playlist)) {
    const clean = [...new Set(input.playlist)].filter(validGameId).slice(0, 6);
    if (!clean.length) return { ok: false };
    playlist = clean;
  } else if (validGameId(input.game)) {
    playlist = [input.game];
  }

  const difficulty =
    input.difficulty !== undefined ? input.difficulty : base.difficulty;
  if (!VALID_DIFFICULTIES.has(difficulty)) return { ok: false };

  const questionsPerGame =
    input.questionsPerGame !== undefined
      ? Number(input.questionsPerGame)
      : base.questionsPerGame;
  if (!VALID_Q_COUNTS.has(questionsPerGame)) return { ok: false };

  const scoring = input.scoring !== undefined ? input.scoring : base.scoring;
  if (!VALID_SCORING.has(scoring)) return { ok: false };

  const maxPlayers =
    input.maxPlayers !== undefined ? Number(input.maxPlayers) : base.maxPlayers;
  if (!Number.isInteger(maxPlayers) || maxPlayers < 2 || maxPlayers > MAX_PLAYERS)
    return { ok: false };

  const locked =
    input.locked !== undefined ? Boolean(input.locked) : base.locked;

  return {
    ok: true,
    settings: {
      playlist,
      difficulty,
      questionsPerGame,
      scoring,
      maxPlayers,
      locked,
    },
  };
}

function levelForTurn(difficulty, turnIndex, totalTurns) {
  if (difficulty === "easy") return 2;
  if (difficulty === "medium") return 5;
  if (difficulty === "hard") return 8;
  const ratio = totalTurns > 1 ? turnIndex / (totalTurns - 1) : 0;
  return Math.max(1, Math.min(9, Math.round(2 + ratio * 6)));
}

function buildSessionTasks(game, difficulty, count, question) {
  const list = [];
  const nbackHistory = [];
  const nbackLevel =
    difficulty === "easy" ? 1 : difficulty === "hard" ? 3 : 2;

  if (game === 5) {
    for (let k = 0; k < nbackLevel; k++) {
      const letter = randomInt(8);
      nbackHistory.push(letter);
      list.push({ level: nbackLevel, turn: 0, totalTurns: count, warm: true, letter });
    }
  }

  for (let i = 0; i < count; i++) {
    const turn = i + 1;
    const lv = levelForTurn(difficulty, i, count);
    const base = { level: lv, turn, totalTurns: count };

    if (game === 0) {
      const q = question(0, lv);
      list.push({
        ...base,
        warm: true,
        cells: q.cells,
        size: q.size,
        marks: q.answers,
      });
      list.push({ ...base, ...q, countNeeded: q.answers.length });
    } else if (game === 1) {
      const q = question(1, lv);
      const target = randomInt(8);
      const arrows = q.cells.map((idx) =>
        idx === q.answers[0]
          ? target
          : (target + 1 + randomInt(Math.max(1, Math.min(4, Math.ceil(lv / 2))))) % 8,
      );
      list.push({ ...base, ...q, arrows, target });
    } else if (game >= 2 && game <= 4) {
      const q = question(game, lv);
      list.push({ ...base, ...q });
    } else if (game === 5) {
      const past = nbackHistory.at(-nbackLevel);
      const same = randomInt(2);
      const letter = same ? past : (past + 1 + randomInt(7)) % 8;
      nbackHistory.push(letter);
      list.push({
        level: nbackLevel,
        turn,
        totalTurns: count,
        letter,
        answers: [same],
      });
    } else if (game === 6) {
      const numColors = Math.min(6, Math.max(4, Math.ceil(lv / 2) + 2));
      const color = randomInt(numColors);
      const word =
        randomInt(5) < 4
          ? (color + 1 + randomInt(numColors - 1)) % numColors
          : color;
      list.push({
        ...base,
        color,
        word,
        colorCount: numColors,
        answers: [color],
      });
    } else if (game === 7) {
      const q = question(7, lv);
      list.push({ ...base, ...q, ordered: true });
    } else if (game === 8) {
      const q = question(8, lv);
      list.push({
        ...base,
        warm: true,
        size: q.size,
        cells: q.cells,
        path: q.path,
        reverse: q.reverse,
        prompt: q.prompt,
      });
      list.push({
        ...base,
        size: q.size,
        cells: q.cells,
        reverse: q.reverse,
        pathLength: q.path.length,
        prompt: q.prompt,
        answers: q.answers,
        ordered: true,
      });
    } else if (game === 9) {
      const q = question(9, lv);
      list.push({ ...base, ...q });
    } else if (game === 10) {
      const q = question(10, lv);
      list.push({ ...base, ...q });
    } else if (game === 11) {
      const q = question(11, lv);
      list.push({
        ...base,
        warm: true,
        size: q.size,
        cols: q.cols,
        cells: q.cells,
        symbols: q.symbols,
        targetSymbol: q.targetSymbol,
      });
      list.push({
        ...base,
        size: q.size,
        cols: q.cols,
        cells: q.cells,
        targetSymbol: q.targetSymbol,
        answers: q.answers,
      });
    }
  }
  return list;
}

function checkChoice(choice, answers, ordered) {
  if (!Array.isArray(choice) || choice.length !== answers.length) return false;
  if (ordered) return answers.every((v, i) => choice[i] === v);
  if (new Set(choice).size !== answers.length) return false;
  return answers.every((v) => choice.includes(v));
}

function sortPlayers(players, scoring) {
  return [...players].sort((a, b) => {
    // Spectators always sit after active players.
    if (a.role !== b.role) return a.role === "player" ? -1 : 1;
    if (scoring === "points") {
      return (
        b.points - a.points ||
        b.correct - a.correct ||
        (a.ms ?? Infinity) - (b.ms ?? Infinity)
      );
    }
    return (
      b.correct / Math.max(1, b.total) - a.correct / Math.max(1, a.total) ||
      b.correct - a.correct ||
      (a.ms ?? Infinity) - (b.ms ?? Infinity)
    );
  });
}

export function engine(
  question,
  now = Date.now,
  { store = new InMemoryRoomStore(), onEvent = () => {} } = {},
) {
  const subscribers = new Map(); // code -> Set<{ token, send }>

  function activePlayersOf(room) {
    return room.players.filter((p) => p.role === "player");
  }

  function startSession(room, idx) {
    room.sessionIndex = idx;
    const gameId = room.settings.playlist[idx];
    room.list = buildSessionTasks(
      gameId,
      room.settings.difficulty,
      room.settings.questionsPerGame,
      question,
    );
    room.phase = "countdown";
    room.start = now() + COUNTDOWN_MS;
    room.nextAt = 0;
    for (const p of room.players) {
      p.step = 0;
      p.sessionDone = p.role !== "player";
      p.sessionCorrect = 0;
      p.sessionTotal = 0;
      p.sessionPoints = 0;
      p.streak = 0;
      p.lastAnswerAt = room.start;
    }
  }

  function advancePhases(room) {
    const ts = now();
    let changed = false;
    if (room.phase === "countdown" && ts >= room.start) {
      room.phase = "playing";
      changed = true;
    }
    if (room.phase === "playing") {
      const active = activePlayersOf(room);
      if (active.length === 0 || active.every((p) => p.sessionDone)) {
        if (room.sessionIndex + 1 < room.settings.playlist.length) {
          room.phase = "intermission";
          room.nextAt = ts + INTERMISSION_MS;
          changed = true;
        } else {
          room.phase = "results";
          room.nextAt = 0;
          for (const p of active) {
            if (p.ms === null) p.ms = Math.max(0, ts - room.runStartedAt);
          }
          changed = true;
          onEvent("session_complete", {
            mode: room.settings.playlist.length > 1 ? "playlist" : "single",
          });
        }
      }
    }
    if (room.phase === "intermission" && room.nextAt && ts >= room.nextAt) {
      startSession(room, room.sessionIndex + 1);
      changed = true;
    }
    return changed;
  }

  function snapshot(room, player) {
    advancePhases(room);
    const ts = now();
    const host = room.players[0] === player;
    const elapsed = room.start ? ts - room.start : 0;
    const isPlaying =
      room.phase === "playing" &&
      player.role === "player" &&
      !player.sessionDone &&
      player.step < room.list.length;
    const rawTask = isPlaying ? room.list[player.step] : null;
    let task = null;
    if (rawTask) {
      const { answers, ...publicTask } = rawTask;
      task = publicTask;
    }
    const sorted = sortPlayers(room.players, room.settings.scoring);
    return {
      code: room.code,
      token: player.token,
      selfId: player.id,
      host,
      role: player.role,
      phase: room.phase,
      run: room.run,
      sessionIndex: room.sessionIndex,
      game: room.settings.playlist[room.sessionIndex] ?? room.settings.playlist[0],
      step: player.step,
      elapsed,
      intermissionLeft:
        room.phase === "intermission"
          ? Math.max(0, room.nextAt - ts)
          : 0,
      started: room.phase !== "lobby",
      settings: {
        ...room.settings,
        hasPassword: Boolean(room.passwordHash),
      },
      task,
      players: sorted.map((p) => ({
        id: p.id,
        name: p.name,
        avatar: p.avatar,
        role: p.role,
        host: room.players[0] === p,
        points: p.points,
        correct: p.correct,
        total: p.total,
        sessionCorrect: p.sessionCorrect,
        sessionTotal: p.sessionTotal,
        sessionPoints: p.sessionPoints,
        sessionDone: p.sessionDone,
        sessionScores: p.sessionScores,
        ms: p.ms,
        level: Math.min(3, Math.floor(p.correct / Math.max(1, room.settings.questionsPerGame))),
      })),
    };
  }

  function broadcast(code) {
    const subs = subscribers.get(code);
    if (!subs || !subs.size) return;
    const room = store.get(code);
    for (const sub of [...subs]) {
      const player = room?.players.find((p) => p.token === sub.token);
      if (!room || !player) {
        try {
          sub.send({ error: "gone" });
        } catch {}
        subs.delete(sub);
      } else {
        try {
          sub.send(snapshot(room, player));
        } catch {
          subs.delete(sub);
        }
      }
    }
    if (!subs.size) subscribers.delete(code);
  }

  function expire() {
    const ts = now();
    for (const [code, room] of store.entries()) {
      const before = room.players.length;
      room.players = room.players.filter((p) => ts - p.seen < PRESENCE_TIMEOUT_MS);
      if (!room.players.length || room.expiry <= ts) {
        store.delete(code);
        broadcast(code);
      } else if (room.players.length !== before || advancePhases(room)) {
        broadcast(code);
      }
    }
  }

  function tick() {
    for (const [code, room] of store.entries()) {
      if (room.phase === "countdown" || room.phase === "intermission") {
        if (advancePhases(room)) broadcast(code);
      }
    }
  }

  function subscribe(codeInput, token, send) {
    const code = normalizeCode(codeInput);
    const room = store.get(code);
    const player = room?.players.find((p) => p.token === token);
    if (!room || !player) return null;
    player.seen = now();
    let subs = subscribers.get(code);
    if (!subs) {
      subs = new Set();
      subscribers.set(code, subs);
    }
    const sub = { token, send };
    subs.add(sub);
    send(snapshot(room, player));
    return () => {
      subs.delete(sub);
      if (!subs.size) subscribers.delete(code);
    };
  }

  let drainUntil = 0;
  let drainReason = "";

  function isDraining() {
    if (drainUntil > 0 && now() >= drainUntil) {
      drainUntil = 0;
      drainReason = "";
      return false;
    }
    return drainUntil > 0;
  }

  function stats() {
    let players = 0;
    let streams = 0;
    for (const room of store.values()) players += room.players.length;
    for (const set of subscribers.values()) streams += set.size;
    return { rooms: store.size, players, streams };
  }

  function drainStatus() {
    expire();
    const draining = isDraining();
    const st = stats();
    return {
      draining,
      reason: draining ? drainReason : "",
      lockExpiresAt: draining ? drainUntil : null,
      presenceTimeoutMs: PRESENCE_TIMEOUT_MS,
      maxLockMs: MAX_DRAIN_LOCK_MS,
      activeRooms: st.rooms,
      activePlayers: st.players,
      activeStreams: st.streams,
      safeToRollout: draining && st.rooms === 0,
    };
  }

  function lockDrain(opts = {}) {
    const rawTtl = Number(opts?.ttlMs);
    const ttlMs = Number.isFinite(rawTtl)
      ? Math.max(MIN_DRAIN_LOCK_MS, Math.min(MAX_DRAIN_LOCK_MS, Math.trunc(rawTtl)))
      : MAX_DRAIN_LOCK_MS;
    const rawReason = typeof opts?.reason === "string" ? opts.reason.trim() : "";
    drainReason = (rawReason || "rollout").slice(0, 64);
    drainUntil = now() + ttlMs;
    return drainStatus();
  }

  function unlockDrain() {
    drainUntil = 0;
    drainReason = "";
    return drainStatus();
  }

  function handle(body) {
    if (!body || typeof body !== "object") return { error: "invalid" };
    const {
      action,
      name,
      avatar,
      token,
      choice,
      step,
      password,
      role,
      targetId,
    } = body;

    const allowed = [
      "create",
      "join",
      "resume",
      "peek",
      "settings",
      "password",
      "role",
      "kick",
      "start",
      "answer",
      "next_session",
      "poll",
      "again",
      "leave",
    ];
    if (!allowed.includes(action)) return { error: "invalid" };

    expire();
    let code = normalizeCode(body.code);
    let room = store.get(code);

    // Lightweight room existence/password check before joining
    if (action === "peek") {
      if (!room) return { error: "gone" };
      return {
        code: room.code,
        exists: true,
        phase: room.phase,
        locked: room.settings.locked,
        hasPassword: Boolean(room.passwordHash),
        playerCount: room.players.length,
        maxPlayers: room.settings.maxPlayers,
      };
    }

    let player = room?.players.find((p) => p.token === token);

    if (action === "resume") {
      if (!room || !player) return { error: "gone" };
      player.seen = now();
      return snapshot(room, player);
    }

    if (action === "create" || action === "join") {
      if (
        typeof name !== "string" ||
        !VALID_NAME.test(name) ||
        !name.trim()
      )
        return { error: "name" };
      const cleanName = name.trim().replace(/\s+/g, " ");
      const normAvatar = normalizeAvatar(avatar);
      if (!normAvatar) return { error: "name" };

      if (action === "create") {
        if (isDraining()) return { error: "draining" };
        if (store.size >= MAX_ROOMS) return { error: "full" };
        const parsed = normalizeSettings(body.settings ?? body, null);
        if (!parsed.ok) return { error: "invalid" };
        code = generateRoomCode(store);
        const pwd =
          typeof password === "string" && password.trim()
            ? hashPassword(password.trim().slice(0, 32))
            : null;
        room = {
          code,
          settings: parsed.settings,
          passwordHash: pwd,
          players: [],
          phase: "lobby",
          run: 0,
          sessionIndex: 0,
          start: 0,
          runStartedAt: 0,
          nextAt: 0,
          list: [],
          expiry: now() + ROOM_TTL_MS,
        };
        store.set(code, room);
      } else {
        if (!room) return { error: "gone" };
        if (room.settings.locked) return { error: "locked" };
        if (room.phase !== "lobby" || room.players.length >= room.settings.maxPlayers)
          return { error: "full" };
        if (room.passwordHash && !verifyPassword(password, room.passwordHash))
          return { error: "password" };
        if (
          room.players.some(
            (p) => p.name.toLowerCase() === cleanName.toLowerCase(),
          )
        )
          return { error: "name" };
      }

      player = {
        id: playerId(),
        name: cleanName,
        avatar: normAvatar,
        token: tokenId(),
        role: "player",
        points: 0,
        correct: 0,
        total: 0,
        sessionCorrect: 0,
        sessionTotal: 0,
        sessionPoints: 0,
        sessionDone: false,
        sessionScores: [],
        streak: 0,
        step: 0,
        ms: null,
        lastAnswerAt: 0,
        seen: now(),
      };
      room.players.push(player);
      broadcast(code);
      return snapshot(room, player);
    }

    if (!room || !player) return { error: "gone" };
    player.seen = now();
    const host = room.players[0] === player;

    if (action === "leave") {
      room.players = room.players.filter((p) => p !== player);
      if (!room.players.length) store.delete(code);
      else advancePhases(room);
      broadcast(code);
      return { left: true };
    }

    if (action === "settings") {
      if (!host || room.phase !== "lobby") return { error: "invalid" };
      const parsed = normalizeSettings(body.settings ?? body, room.settings);
      if (!parsed.ok) return { error: "invalid" };
      if (parsed.settings.maxPlayers < room.players.length)
        parsed.settings.maxPlayers = Math.min(MAX_PLAYERS, room.players.length);
      room.settings = parsed.settings;
      broadcast(code);
      return snapshot(room, player);
    }

    if (action === "password") {
      if (!host || room.phase !== "lobby") return { error: "invalid" };
      if (typeof password !== "string" || password.length > 32)
        return { error: "invalid" };
      room.passwordHash = password.trim() ? hashPassword(password.trim()) : null;
      broadcast(code);
      return snapshot(room, player);
    }

    if (action === "role") {
      if (room.phase !== "lobby") return { error: "invalid" };
      if (role !== "player" && role !== "spectator") return { error: "invalid" };
      player.role = role;
      broadcast(code);
      return snapshot(room, player);
    }

    if (action === "kick") {
      if (!host || typeof targetId !== "string") return { error: "invalid" };
      const target = room.players.find((p) => p.id === targetId);
      if (!target || target === player) return { error: "invalid" };
      room.players = room.players.filter((p) => p !== target);
      advancePhases(room);
      broadcast(code);
      return snapshot(room, player);
    }

    if (action === "start") {
      if (!host || room.phase !== "lobby") return { error: "invalid" };
      if (activePlayersOf(room).length < 2) return { error: "invalid" };
      room.run++;
      room.runStartedAt = now() + COUNTDOWN_MS;
      for (const p of room.players) {
        p.points = 0;
        p.correct = 0;
        p.total = 0;
        p.ms = null;
        p.sessionScores = Array(room.settings.playlist.length).fill(0);
      }
      startSession(room, 0);
      broadcast(code);
      return snapshot(room, player);
    }

    if (action === "next_session") {
      if (!host || room.phase !== "intermission") return { error: "invalid" };
      startSession(room, room.sessionIndex + 1);
      broadcast(code);
      return snapshot(room, player);
    }

    if (action === "again") {
      if (!host || room.phase !== "results") return { error: "invalid" };
      room.phase = "lobby";
      room.start = 0;
      room.nextAt = 0;
      room.sessionIndex = 0;
      room.list = [];
      for (const p of room.players) {
        p.points = 0;
        p.correct = 0;
        p.total = 0;
        p.sessionCorrect = 0;
        p.sessionTotal = 0;
        p.sessionPoints = 0;
        p.sessionDone = false;
        p.sessionScores = [];
        p.streak = 0;
        p.step = 0;
        p.ms = null;
      }
      broadcast(code);
      return snapshot(room, player);
    }

    if (action === "answer") {
      advancePhases(room);
      if (
        room.phase !== "playing" ||
        player.role !== "player" ||
        player.sessionDone ||
        step !== player.step ||
        body.run !== room.run ||
        (body.sessionIndex !== undefined &&
          body.sessionIndex !== room.sessionIndex)
      )
        return { error: "stale" };

      const q = room.list[step];
      if (!q) return { error: "stale" };
      const ts = now();

      if (!q.warm) {
        if (
          !Array.isArray(choice) ||
          choice.length > 32 ||
          !choice.every(Number.isSafeInteger)
        )
          return { error: "invalid" };
        const ok = checkChoice(choice, q.answers, Boolean(q.ordered));
        player.total++;
        player.sessionTotal++;
        if (ok) {
          player.correct++;
          player.sessionCorrect++;
          player.streak++;
          const dt = Math.max(0, ts - Math.max(room.start, player.lastAnswerAt));
          const speedBonus = Math.max(0, Math.round(60 * (1 - Math.min(dt, 15000) / 15000)));
          const streakBonus = Math.min(60, Math.max(0, (player.streak - 1) * 15));
          const earned = 100 + speedBonus + streakBonus;
          player.points += earned;
          player.sessionPoints += earned;
          player.sessionScores[room.sessionIndex] =
            (player.sessionScores[room.sessionIndex] ?? 0) +
            (room.settings.scoring === "points" ? earned : 1);
        } else {
          player.streak = 0;
        }
        player.lastAnswerAt = ts;
      } else {
        player.lastAnswerAt = ts;
      }

      player.step++;
      if (player.step >= room.list.length) {
        player.sessionDone = true;
        if (room.sessionIndex === room.settings.playlist.length - 1) {
          player.ms = Math.max(0, ts - room.runStartedAt);
        }
      }
      advancePhases(room);
      broadcast(code);
      return snapshot(room, player);
    }

    // poll
    const changed = advancePhases(room);
    if (changed) broadcast(code);
    return snapshot(room, player);
  }

  return { handle, expire, tick, subscribe, stats, lockDrain, unlockDrain, drainStatus };
}
