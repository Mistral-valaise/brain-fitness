import { icon } from "./icons.js";
import { colors, ink } from "./lab.js";
import { labels } from "./lang.js";

type Player = {
  name: string;
  avatar: number;
  correct: number;
  total: number;
  level: number;
  ms: number | null;
};
type Task = {
  level: number;
  turn: number;
  warm?: boolean;
  letter: number;
  marks?: number[];
  cells: number[];
  size: number;
  target: number;
  arrows: number[];
  prompt: string;
  word: number;
  color: number;
};
type Room = {
  code: string;
  token: string;
  game: number;
  run: number;
  step: number;
  elapsed: number;
  host: boolean;
  started: boolean;
  players: Player[];
  task: Task | null;
};
const faces = ["sun", "moon", "orbit", "wind", "ink", "focus"];
const arrows = "↑↗→↘↓↙←↖";
const time = (ms: number) =>
  Math.floor(ms / 60000) +
  ":" +
  String(Math.floor(ms / 1000) % 60).padStart(2, "0");
const endpoint = "/room";
export function rooms(
  root: HTMLElement,
  language: () => number,
  show: (topic: number) => void,
) {
  const recall = [4, 7, 10];
  const tr = (s: string) => s.split("|")[language()];
  const t = (i: number) => tr(labels[i]);
  const available = !!document.querySelector('meta[name="bf-rooms"]');
  const invitation = () => /^#room=([\w-]{24})$/.exec(location.hash)?.[1];
  const games = () => [
    t(5),
    t(6),
    t(7),
    tr("Zahlenfolgen|Sequences|Suites|Series"),
    tr("Fehlende Zahl|Missing number|Nombre manquant|Número oculto"),
    "N-back",
    tr("Farbfokus|Color focus|Défi couleur|Foco de color"),
  ];
  const heading = () =>
    tr("Trainingsraum|Training room|Salle de jeu|Sala de juego");
  const btn = (action: string, label: string, style = "primary") =>
    `<button data-room="${action}" class="${style}">${label}</button>`;
  const card = () =>
    available
      ? btn(
          "open",
          `<svg width="32" height="32" viewBox="0 0 32 32" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><circle cx="12" cy="10" r="5"/><path d="M3 27v-3a9 8 0 0 1 18 0v3M21 5a5 5 0 0 1 0 10m2 3q6 1 6 9"/></svg><strong>${heading()}</strong><span>2–8　→</span>`,
          "hall",
        )
      : "";
  let room: Room | undefined,
    avatar = 0,
    name = "",
    game = 0,
    selected: number[] = [],
    active = false,
    epoch = 0,
    busy = false,
    polling = false;
  const link = () =>
    location.origin + location.pathname + "#room=" + room!.code;
  const api = (action: string, data: object = {}) =>
    fetch(endpoint, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      cache: "no-store",
      credentials: "omit",
      referrerPolicy: "no-referrer",
      keepalive: action === "leave",
      signal: AbortSignal.timeout(6000),
      body: JSON.stringify({
        action,
        code: room?.code ?? invitation(),
        token: room?.token,
        step: room?.step,
        run: room?.run,
        ...data,
      }),
    }).then((r) => r.json());
  function close() {
    if (room) void api("leave").catch(() => {});
    if (invitation()) history.replaceState(null, "", location.pathname);
    active = busy = polling = false;
    room = undefined;
    selected = [];
    epoch++;
  }
  const badge = (i: number) =>
    `<span class="avatar av${i}">${icon(faces[i])}</span>`;
  function form() {
    return `<p>${tr("Wähle einen Spitznamen und ein Symbol.|Choose a nickname and an icon.|Choisis un pseudo et une icône.|Elige un apodo y un icono.")}</p>
 <input id="nickname" autocomplete="off" maxlength="20" placeholder="${tr("Spitzname|Nickname|Pseudo|Apodo")}" aria-label="${tr("Spitzname|Nickname|Pseudo|Apodo")}">
 <div class="faces">${faces.map((_, i) => `<button aria-label="Avatar ${i + 1}" aria-pressed="${i === avatar}" data-room="face${i}">${badge(i)}</button>`).join("")}</div>
 ${
   invitation()
     ? ""
     : `<label>${t(31)} <select id="discipline">${games()
         .map(
           (g, i) =>
             `<option value="${i}" ${i === game ? "selected" : ""}>${g}</option>`,
         )
         .join("")}</select></label>`
 }
 <p>${btn("enter", invitation() ? tr("Beitreten|Join|Rejoindre|Unirse") : tr("Raum erstellen|Create room|Créer une salle|Crear sala"))}</p>`;
  }
  function board(r: Room) {
    return `<h3>${tr("Rangliste|Standings|Classement|Clasificación")}</h3>
 <div class="standings">${r.players.map((p, i) => `<div>${badge(p.avatar)}<strong class="who"></strong><small>${t(11)} ${p.level}</small><span>${p.total ? Math.round((p.correct / p.total) * 100) + "%" : "–"}</span><span>${p.ms === null ? (r.started ? p.total + "/15" : "") : time(p.ms)}</span></div>`).join("")}</div>`;
  }
  function task(g: number, q: Task) {
    const next = btn(
      "warm",
      q.marks ? t(20) : tr("Merken|Remember|Mémoriser|Memorizar"),
    );
    if (g === 5)
      return `<p>${q.level}-back</p><div class="stimulus" style="color:white">${"BKMRHTXS"[q.letter]}</div>${q.warm ? next : `<div class="tools">${btn("pick0", tr("Anders|Different|Différent|Distinta"))}${btn("pick1", tr("Gleich|Same|Identique|Igual"))}</div>`}`;
    if (g === 6)
      return `<div class="stimulus" style="color:${ink[q.color]}">${tr(colors[q.word])}</div><div class="answers">${colors
        .slice(0, q.level + 3)
        .map((c, i) => btn("pick" + i, tr(c)))
        .join("")}</div>`;
    const title =
      g === 0
        ? t(q.warm ? 17 : 21)
        : g === 1
          ? "◎ " + arrows[q.target]
          : q.prompt;
    return `<h3>${title}</h3><div class="grid g${Math.min(g, 2)}" style="--size:${q.size}">${q.cells
      .map((v, i) => {
        const marked = q.marks?.includes(v) || selected.includes(v);
        return `<button ${q.warm ? "disabled" : ""} aria-label="${t(30)} ${i + 1} ${g === 0 ? (marked ? "●" : "") : g === 1 ? arrows[q.arrows[i]] : v}" class="${marked ? "right" : ""}" data-room="pick${v}">${g === 0 ? (marked ? "●" : "") : g === 1 ? arrows[q.arrows[i]] : v}</button>`;
      })
      .join(
        "",
      )}</div>${q.warm ? next : g === 0 ? btn("confirm", t(23) + " · " + selected.length + "/" + recall[q.level - 1]) : ""}`;
  }
  function arena(r: Room) {
    const done = r.players.every((p) => p.ms !== null);
    if (!r.started)
      return `<input id="invite" readonly aria-label="Link" value=""><div class="tools">${btn("share", tr("Link teilen|Share link|Partager|Compartir"))}</div>
 ${r.host && r.players.length >= 2 ? btn("start", tr("Gemeinsam starten|Start together|Démarrer ensemble|Empezar juntos")) : tr("Warte auf den Start …|Waiting to start…|En attente du départ…|Esperando el inicio…")}`;
    if (r.elapsed < 0) return `<h1>${Math.ceil(-r.elapsed / 1000)}</h1>`;
    if (!r.task) {
      const me = r.players.find((p) => p.name === name.trim())!;
      return (
        `<h3>${tr("Dein Ergebnis|Your result|Ton résultat|Tu resultado")} · ${me.correct}/${me.total}</h3>` +
        (done
          ? r.host
            ? btn("again", tr("Revanche|Rematch|Rejouer|Revancha"))
            : t(26)
          : tr(
              "Warte auf die anderen …|Waiting for others…|En attente des autres…|Esperando al resto…",
            ))
      );
    }
    return `<small>${t(11)} ${r.task.level} · ${r.task.turn ?? "…"} / 5 · <time id="elapsed">${time(r.elapsed)}</time></small>${task(r.game, r.task)}`;
  }
  function updateBoard() {
    if (!room) return;
    const area = root.querySelector("#ranks")!;
    area.innerHTML = board(room);
    area.querySelectorAll(".who").forEach((el, i) => {
      const player = room!.players[i];
      el.textContent = player.name;
      if (player.name === name.trim()) el.parentElement!.classList.add("self");
    });
    const clock = root.querySelector("#elapsed");
    if (clock) clock.textContent = time(room.elapsed);
  }
  function draw() {
    show(room?.started ? (room.game === 0 ? 11 : room.game) : 10);
    root.innerHTML = `<section class="panel studio room">${btn("exit", "← " + t(22), "link")}<h2>${room ? games()[room.game] : heading()}</h2>
 <p class="rules">${tr("3 Stufen · 4 von 5 richtig zum Aufstieg|3 levels · 4 of 5 correct to advance|3 niveaux · 4 sur 5 pour avancer|3 niveles · 4 de 5 para avanzar")}</p>
 ${room ? arena(room) : form()}<p role="status"></p><div id="ranks"></div></section>`;
    const input = root.querySelector<HTMLInputElement>("#nickname");
    if (input) {
      input.value = name;
      input.oninput = () => (name = input.value);
    }
    const select = root.querySelector<HTMLSelectElement>("#discipline");
    if (select) select.onchange = () => (game = Number(select.value));
    const invite = root.querySelector<HTMLInputElement>("#invite");
    if (invite) {
      invite.value = link();
      invite.onclick = () => invite.select();
    }
    updateBoard();
  }
  const notify = (s: string) => {
    const status = root.querySelector("[role=status]");
    if (status) status.textContent = tr(s);
  };
  async function request(action: string, data: object = {}) {
    if (busy) return;
    const poll = action === "poll";
    if (poll && polling) return;
    if (poll) polling = true;
    else {
      busy = true;
      polling = false;
      epoch++;
    }
    const ticket = epoch;
    try {
      const result = await api(action, data);
      if (!active || ticket !== epoch) return;
      if (result.error === "gone") {
        room = undefined;
        draw();
        notify("Raum abgelaufen|Room expired|Salle expirée|Sala caducada");
        return;
      }
      if (result.error === "name") {
        notify(
          "Anderen Namen wählen (1–20 Zeichen)|Choose another name (1–20 characters)|Choisis un autre pseudo (1–20 caractères)|Elige otro nombre (1–20 caracteres)",
        );
        return;
      }
      if (result.error === "full") {
        notify(
          "Voll oder gestartet|Full or started|Complet ou en cours|Llena o en curso",
        );
        return;
      }
      if (!result.players) throw Error();
      notify("|||");
      if (action === "create" || action === "join")
        name = String((data as { name: string }).name);
      const prev = room;
      room = result;
      if (!prev || prev.step !== result.step || prev.run !== result.run)
        selected = [];
      if (
        poll &&
        prev &&
        prev.started === result.started &&
        prev.elapsed >= 0 &&
        prev.step === result.step &&
        prev.run === result.run &&
        prev.host === result.host &&
        prev.players.length === result.players.length &&
        prev.players.every((p) => p.ms !== null) ===
          result.players.every((p: Player) => p.ms !== null)
      )
        updateBoard();
      else draw();
    } catch {
      if (active && ticket === epoch)
        notify(
          "Verbindung prüfen|Check connection|Vérifie la connexion|Comprueba la conexión",
        );
    } finally {
      if (ticket === epoch) {
        busy = false;
        polling = false;
      }
    }
  }
  setInterval(() => {
    if (active && room) void request("poll");
  }, 850);
  function act(key: string) {
    if (key === "open") {
      active = true;
      draw();
      window.scrollTo(0, 0);
      return;
    }
    if (busy) return;
    if (key.startsWith("face")) {
      avatar = Number(key.slice(4));
      draw();
      return;
    }
    if (key === "enter")
      return request(invitation() ? "join" : "create", { name, avatar, game });
    if (key === "share") {
      if (navigator.share)
        return navigator.share({ url: link() }).catch(() => {});
      root.querySelector<HTMLInputElement>("#invite")?.select();
      return navigator.clipboard
        ?.writeText(link())
        .then(() => notify("Kopiert|Copied|Copié|Copiado"))
        .catch(() => {});
    }
    if (key.startsWith("pick")) {
      const v = Number(key.slice(4));
      if (room?.game !== 0) return request("answer", { choice: [v] });
      if (
        !selected.includes(v) &&
        selected.length === recall[room.task!.level - 1]
      )
        return;
      selected = selected.includes(v)
        ? selected.filter((x) => x !== v)
        : [...selected, v];
      draw();
      return;
    }
    if (key === "confirm" && selected.length !== recall[room!.task!.level - 1])
      return;
    if (key === "warm" || key === "confirm")
      return request("answer", { choice: selected });
    return request(key);
  }
  return { card, draw, act, close, invited: available && !!invitation() };
}
