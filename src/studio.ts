import { icon } from "./icons.js";
import { puzzles } from "./puzzles.js";
export function slide(board: number[], dir: number) {
  const result = board.slice();
  for (let n = 0; n < 4; n++) {
    const line = [0, 1, 2, 3].map((i) => (dir % 2 ? i * 4 + n : n * 4 + i));
    if (dir >= 2) line.reverse();
    const values = line.map((i) => board[i]).filter(Boolean);
    for (const i of line) {
      let x = values.shift() || 0;
      if (x === values[0]) x += values.shift()!;
      result[i] = x;
    }
  }
  return result;
}
const directions = ["←", "↑", "→", "↓"];
const goals = [512, 1024, 2048];
const blank = () => Array(81).fill(0) as number[];
export function studio(
  root: HTMLElement,
  language: () => number,
  exit: () => void,
  onWin: (event: "orbit" | "sudoku") => void,
  tools: { start(): void; finish(): void; reset(): void },
) {
  const tr = (s: string) => s.split("|")[language()];
  const levels = () =>
    [
      "Leicht|Easy|Facile|Fácil",
      "Mittel|Medium|Intermédiaire|Medio",
      "Schwer|Hard|Difficile|Difícil",
    ].map(tr);
  let kind = "",
    level = -1,
    selected = 0,
    pencil = false;
  let prefs = {
    dark: matchMedia("(prefers-color-scheme: dark)").matches,
    sound: false,
  };
  let state = { index: 0, board: blank(), notes: blank(), pending: 0 };
  const memory = new Map<string, string>();
  const key = () => "bf-" + kind + "-" + level;
  function save(k: string, value: unknown) {
    const json = JSON.stringify(value);
    memory.set(k, json);
    try {
      localStorage.setItem(k, json);
    } catch {
      document.querySelector("footer")!.textContent = tr(
        "Nur temporär gespeichert|Temporary storage only|Stockage temporaire|Solo temporal",
      );
    }
  }
  function read(k: string) {
    try {
      return JSON.parse(memory.get(k) ?? localStorage.getItem(k) ?? "null");
    } catch {
      return null;
    }
  }
  prefs = read("bf-prefs") ?? prefs;
  const controls = document.createElement("div");
  controls.className = "controls";
  document
    .querySelector("header")!
    .insertBefore(controls, document.querySelector("select"));
  let audio: AudioContext | undefined;
  function beep() {
    if (!prefs.sound || !window.AudioContext) return;
    audio ??= new AudioContext();
    const osc = audio.createOscillator(),
      gain = audio.createGain();
    gain.gain.value = 0.05;
    gain.gain.exponentialRampToValueAtTime(0.0001, audio.currentTime + 0.12);
    osc.frequency.value = 590;
    osc.connect(gain).connect(audio.destination);
    osc.start();
    osc.stop(audio.currentTime + 0.13);
  }
  function settings() {
    document.body.classList.toggle("dark", prefs.dark);
    controls.innerHTML =
      '<button aria-pressed="' +
      prefs.dark +
      '" aria-label="' +
      tr("Dunkelmodus|Dark mode|Mode sombre|Modo oscuro") +
      '">' +
      icon(prefs.dark ? "sun" : "moon") +
      '</button><button aria-pressed="' +
      prefs.sound +
      '" aria-label="' +
      tr("Ton|Sound|Son|Sonido") +
      '">' +
      icon(prefs.sound ? "sound" : "mute") +
      "</button>";
  }
  let soundChange = () => false;
  controls.onclick = (e) => {
    const b = (e.target as Element).closest("button");
    if (!b) return;
    if (b === controls.firstChild) prefs.dark = !prefs.dark;
    else prefs.sound = !prefs.sound;
    save("bf-prefs", prefs);
    settings();
    if (!soundChange()) beep();
  };
  settings();
  const isSudoku = () => kind === "sudoku";
  const pair = () => puzzles[level][state.index];
  const won = () =>
    isSudoku()
      ? state.board.join("") === pair()[1]
      : Math.max(...state.board) >= goals[level];
  const stuck = () =>
    !isSudoku() &&
    !state.pending &&
    directions.every(
      (_, d) => slide(state.board, d).join() === state.board.join(),
    );
  function start(index: number) {
    state = {
      index,
      board: isSudoku()
        ? Array.from(puzzles[level][index][0], Number)
        : [0, 0, 2, 0, 0, 0, 0, 0, 0, 2, 0, 0, 0, 0, 0, 0],
      notes: blank(),
      pending: 0,
    };
    save(key(), state);
  }
  function spawn(value: number) {
    const empty = state.board.flatMap((v, i) => (v ? [] : [i]));
    if (empty.length)
      state.board[empty[Math.floor(Math.random() * empty.length)]] = value;
  }
  function choose() {
    tools.start();
    if (won() || stuck()) tools.finish();
    if (!isSudoku() && state.pending) {
      spawn(state.pending);
      state.pending = 0;
      save(key(), state);
    }
    selected = isSudoku() ? state.board.indexOf(0) : 0;
    pencil = false;
  }
  function move(dir: number) {
    if (state.pending || won() || stuck()) return;
    const next = slide(state.board, dir);
    if (next.join() === state.board.join()) return;
    state.board = next;
    if (!won()) spawn(Math.random() < 0.15 ? 4 : 2);
    changed();
  }
  function changed() {
    if (won() || stuck()) tools.finish();
    if (won()) onWin(isSudoku() ? "sudoku" : "orbit");
    save(key(), state);
    draw();
    beep();
  }
  const btn = (action: string, label: string, cls = "") =>
    `<button data-studio="${action}" class="${cls}">${label}</button>`;
  function sudoku() {
    const [given, solution] = pair();
    const cells = state.board
      .map((v, i) => {
        const fixed = given[i] !== "0";
        const cls =
          (fixed ? "fixed " : "") +
          (selected === i ? "active " : "") +
          (v && String(v) !== solution[i] ? "error" : "");
        const notes = Array.from({ length: 9 }, (_, j) =>
          state.notes[i] & (1 << (j + 1)) ? j + 1 : " ",
        ).join("");
        return btn(
          "cell" + i,
          v ? String(v) : "<span>" + notes + "</span>",
          cls,
        );
      })
      .join("");
    return (
      '<div class="sudoku">' +
      cells +
      "</div>" +
      (won()
        ? ""
        : `<div class="digits">${Array.from({ length: 9 }, (_, i) => btn("num" + (i + 1), String(i + 1))).join("")}</div>
 <div class="tools">${btn("notes", "✎ " + tr("Notizen|Notes|Notes|Notas"), pencil ? "active" : "")}${btn("num0", "⌫")}${btn("hint", tr("Tipp|Hint|Indice|Pista"))}</div>`)
    );
  }
  function tiles() {
    const msg = tr(
      "Wische, um gleiche Zahlen zu verbinden.|Swipe to merge equal numbers.|Glisse pour fusionner les nombres identiques.|Desliza para unir números iguales.",
    );
    return `<p aria-live="polite">${won() || stuck() ? "" : msg}</p><div class="fusion">${state.board.map((v, i) => btn("tile" + i, String(v || (state.pending ? "＋" : "")), v ? "tone" + (Math.log2(v) % 5) : "empty")).join("")}</div>
 ${state.pending || won() || stuck() ? "" : '<div class="tools">' + directions.map((d, i) => btn("dir" + i, d)).join("") + "</div>"}`;
  }
  function draw() {
    settings();
    const title = isSudoku() ? "Sudoku" : "Orbit Merge";
    const back = btn("back", "← " + tr("Zurück|Back|Retour|Volver"), "link");
    const options = levels()
      .map((name, i) =>
        btn(
          "level" + i,
          name + (isSudoku() ? "" : " · " + goals[i]),
          level === i ? "active" : "",
        ),
      )
      .join("");
    let content = "";
    if (level >= 0) {
      const status = won()
        ? tr("Geschafft!|You did it!|Bravo !|¡Lo lograste!")
        : stuck()
          ? tr("Keine Züge mehr|No moves left|Plus de coups|Sin movimientos")
          : isSudoku()
            ? "#" + (state.index + 1) + " / 5"
            : "◎ " + goals[level];
      content =
        '<strong role="status">' +
        status +
        "</strong>" +
        (isSudoku() ? sudoku() : tiles()) +
        btn(
          "new",
          tr("Neues Spiel|New game|Nouvelle partie|Nueva partida"),
          "link",
        );
    }
    root.innerHTML = `<section class="panel studio">${back}<h2>${title}</h2><div class="tools">${options}</div>${content}</section>`;
  }
  function act(action: string) {
    const n = Number(action.match(/\d+$/)?.[0] ?? 0);
    if (action === "back") {
      kind = "";
      level = -1;
      exit();
      return;
    }
    if (action.startsWith("level")) {
      level = n;
      const old = read(key());
      if (
        old &&
        Array.isArray(old.board) &&
        old.board.length === (isSudoku() ? 81 : 16) &&
        old.board.every(Number.isSafeInteger) &&
        Array.isArray(old.notes) &&
        old.notes.every(Number.isSafeInteger) &&
        Number.isInteger(old.index) &&
        old.index >= 0 &&
        old.index < 5 &&
        [0, 2, 4].includes(old.pending)
      )
        state = old;
      else start(0);
      choose();
      draw();
      return;
    }
    if (action === "new") {
      if (
        !won() &&
        !stuck() &&
        !confirm(
          tr(
            "Aktuelles Spiel ersetzen?|Replace this game?|Remplacer cette partie ?|¿Reemplazar la partida?",
          ),
        )
      )
        return;
      start((state.index + 1) % 5);
      choose();
      draw();
      return;
    }
    if (won() || stuck()) return;
    if (action.startsWith("dir")) return move(n);
    if (!isSudoku()) return;
    if (action.startsWith("cell")) selected = n;
    else if (action === "notes") pencil = !pencil;
    else if (selected >= 0 && pair()[0][selected] === "0") {
      if (action === "hint") {
        state.board[selected] = Number(pair()[1][selected]);
        state.notes[selected] = 0;
      } else if (n && pencil && !state.board[selected])
        state.notes[selected] ^= 1 << n;
      else {
        state.board[selected] = n;
        state.notes[selected] = 0;
      }
      changed();
      return;
    }
    draw();
  }
  window.addEventListener("keydown", (e) => {
    if (
      document.querySelector("dialog[open]") ||
      !kind ||
      level < 0 ||
      e.target instanceof HTMLSelectElement ||
      e.ctrlKey ||
      e.metaKey ||
      e.altKey
    )
      return;
    const d = ["ArrowLeft", "ArrowUp", "ArrowRight", "ArrowDown"].indexOf(
      e.key,
    );
    if (d >= 0) {
      e.preventDefault();
      if (!isSudoku()) move(d);
      else act("cell" + ((selected + [80, 72, 1, 9][d]) % 81));
    } else if (isSudoku() && /^[1-9]$|^Backspace$|^Delete$/.test(e.key))
      act("num" + (Number(e.key) || 0));
  });
  let origin: number[] | undefined;
  root.addEventListener("pointerdown", (e) => {
    if ((e.target as Element).closest(".fusion"))
      root.setPointerCapture(e.pointerId);
    origin = (e.target as Element).closest(".fusion")
      ? [e.clientX, e.clientY]
      : undefined;
  });
  root.addEventListener("pointercancel", () => {
    origin = undefined;
  });
  root.addEventListener("pointerup", (e) => {
    if (!origin || kind !== "orbit" || level < 0 || state.pending) return;
    const x = e.clientX - origin[0],
      y = e.clientY - origin[1];
    origin = undefined;
    if (Math.max(Math.abs(x), Math.abs(y)) > 28)
      move(Math.abs(x) > Math.abs(y) ? (x < 0 ? 0 : 2) : y < 0 ? 1 : 3);
  });
  return {
    sound: () => prefs.sound,
    onSound(fn: () => boolean) {
      soundChange = fn;
    },
    topic: () => (isSudoku() ? 8 : 7),
    settings,
    beep,
    draw,
    act,
    open(name: string) {
      kind = name;
      level = -1;
      draw();
      window.scrollTo(0, 0);
    },
    cards: () =>
      `<h2>${tr("Freie Spiele|Free play|Jeux libres|Juego libre")}</h2><div class="extras">${btn("orbit", icon("orbit") + "Orbit Merge")}${btn("sudoku", icon("sudoku") + "Sudoku")}</div>`,
  };
}
