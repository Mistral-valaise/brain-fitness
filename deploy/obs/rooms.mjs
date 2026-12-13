import { randomBytes } from "node:crypto";
const id = () => randomBytes(18).toString("base64url");
const random = (n) => Math.floor(Math.random() * n);
const valid = (value, count) =>
  Number.isInteger(value) && value >= 0 && value < count;

function prompts(game, question) {
  const list = [];
  for (let level = 1; level <= 3; level++) {
    const history = [];
    if (game === 5)
      for (let k = 0; k < level; k++) {
        history.push(random(8));
        list.push({ level, warm: true, letter: history[k] });
      }
    for (let turn = 1; turn <= 5; turn++) {
      const base = { level, turn };
      if (game < 5) {
        const q = question(game, [2, 5, 8][level - 1]);
        if (game === 0)
          list.push({
            ...base,
            warm: true,
            cells: q.cells,
            size: q.size,
            marks: q.answers,
          });
        if (game === 1) {
          const target = random(8);
          base.arrows = q.cells.map((i) =>
            i === q.answers[0] ? target : (target + 1 + random(level)) % 8,
          );
          base.target = target;
        }
        list.push({ ...base, ...q });
      } else if (game === 5) {
        const past = history.at(-level);
        const same = random(2);
        const letter = same ? past : (past + 1 + random(7)) % 8;
        history.push(letter);
        list.push({ ...base, letter, answers: [same] });
      } else {
        const color = random(level + 3);
        list.push({
          ...base,
          color,
          word: random(level + 3),
          answers: [color],
        });
      }
    }
  }
  return list;
}
function rank(a, b) {
  return (
    b.level - a.level ||
    b.correct / Math.max(1, b.total) - a.correct / Math.max(1, a.total) ||
    (a.ms ?? Infinity) - (b.ms ?? Infinity)
  );
}
export function engine(question, now = Date.now) {
  const rooms = new Map();
  function expire() {
    for (const [code, room] of rooms) {
      room.players = room.players.filter((p) => now() - p.seen < 90000);
      if (!room.players.length || room.expiry <= now()) rooms.delete(code);
    }
  }
  function handle(body) {
    if (!body || typeof body !== "object") return { error: "invalid" };
    const { action, name, avatar, game, token, choice, step } = body;
    if (
      !["create", "join", "start", "answer", "poll", "again", "leave"].includes(
        action,
      )
    )
      return { error: "invalid" };
    let code = body.code;
    expire();
    let room = rooms.get(code);
    let player = room?.players.find((p) => p.token === token);
    if (action === "create" || action === "join") {
      if (
        typeof name !== "string" ||
        !/^([\p{L}\p{M}\p{N} _-]){1,20}$/u.test(name) ||
        !name.trim() ||
        !valid(avatar, 6)
      )
        return { error: "name" };
      if (action === "create") {
        if (!valid(game, 7) || rooms.size >= 100) return { error: "full" };
        code = id();
        room = { game, players: [], start: 0, expiry: now() + 3600000, run: 0 };
        rooms.set(code, room);
      }
      if (!room) return { error: "gone" };
      if (room.start || room.players.length >= 8) return { error: "full" };
      if (
        room.players.some(
          (p) => p.name.toLowerCase() === name.trim().toLowerCase(),
        )
      )
        return { error: "name" };
      player = {
        name: name.trim(),
        avatar,
        token: id(),
        level: 0,
        total: 0,
        step: 0,
        correct: 0,
        ms: null,
        stage: 0,
      };
      room.players.push(player);
    }
    if (!room || !player) return { error: "gone" };
    player.seen = now();
    const host = room.players[0] === player;
    if (action === "leave") {
      room.players = room.players.filter((p) => p !== player);
      if (!room.players.length) rooms.delete(code);
      return { left: true };
    }
    if (action === "start") {
      if (!host || room.players.length < 2 || room.start)
        return { error: "invalid" };
      room.list = prompts(room.game, question);
      room.run++;
      room.start = now() + 3000;
    }
    if (action === "again") {
      if (!host || !room.start || !room.players.every((p) => p.ms !== null))
        return { error: "invalid" };
      room.start = 0;
      for (const p of room.players)
        Object.assign(p, {
          level: 0,
          total: 0,
          correct: 0,
          step: 0,
          stage: 0,
          ms: null,
        });
    }
    if (action === "answer") {
      if (
        !room.start ||
        now() < room.start ||
        step !== player.step ||
        body.run !== room.run ||
        player.ms !== null
      )
        return { error: "stale" };
      const q = room.list[step];
      if (!q.warm) {
        if (
          !Array.isArray(choice) ||
          choice.length > 16 ||
          !choice.every(Number.isSafeInteger)
        )
          return { error: "invalid" };
        const ok =
          choice.length === q.answers.length &&
          q.answers.every((v) => choice.includes(v));
        player.total++;
        if (ok) {
          player.correct++;
          player.stage++;
        }
        if (q.turn === 5) {
          if (player.stage >= 4) player.level = q.level;
          if (player.stage < 4 || q.level === 3) player.ms = now() - room.start;
          player.stage = 0;
        }
      }
      player.step++;
    }
    const elapsed = room.start ? now() - room.start : 0;
    const active = room.start && elapsed >= 0 && player.ms === null;
    const { answers, ...task } = active ? room.list[player.step] : {};
    return {
      code,
      token: player.token,
      host,
      game: room.game,
      run: room.run,
      step: player.step,
      elapsed,
      started: Boolean(room.start),
      task: active ? task : null,
      players: room.players
        .map(({ name, avatar, correct, total, ms, level }) => ({
          name,
          avatar,
          correct,
          total,
          ms,
          level,
        }))
        .sort(rank),
    };
  }
  return { handle, expire };
}
export function roomApi(question) {
  const { handle, expire } = engine(question);
  setInterval(expire, 60000).unref();
  let budget = 400;
  setInterval(() => (budget = 400), 1000).unref();
  return async function (req, res) {
    res.setHeader("Cache-Control", "no-store");
    res.setHeader("Content-Type", "application/json");
    if (
      req.method !== "POST" ||
      req.headers["content-type"] !== "application/json" ||
      !["same-origin", undefined].includes(req.headers["sec-fetch-site"]) ||
      Number(req.headers["content-length"]) > 1024 ||
      --budget < 0
    )
      return res.writeHead(400).end("{}");
    try {
      const parts = [];
      let bytes = 0;
      for await (const part of req) {
        bytes += part.length;
        if (bytes > 1024) return res.writeHead(413).end("{}");
        parts.push(part);
      }
      res.end(
        JSON.stringify(handle(JSON.parse(Buffer.concat(parts).toString()))),
      );
    } catch {
      res.writeHead(400).end("{}");
    }
  };
}
