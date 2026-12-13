import { breathGuide } from "./breath.js";
import { icon } from "./icons.js";
const presets = [
  [4, 7, 8, 0, 4],
  [4, 4, 4, 4, 4],
];
const labels = [
  "Einatmen|Inhale|Inspirer|Inhala",
  "Halten|Hold|Retenir|Mantén",
  "Ausatmen|Exhale|Expirer|Exhala",
  "Pause|Rest|Pause|Descansa",
  "Runden|Cycles|Cycles|Ciclos",
];
export const ink = [
  "#ff737c",
  "#72acff",
  "#53dcb5",
  "#ffc966",
  "#db9aff",
  "#ff9858",
];
export const colors = [
  "Rot|Red|Rouge|Rojo",
  "Blau|Blue|Bleu|Azul",
  "Grün|Green|Vert|Verde",
  "Gelb|Yellow|Jaune|Amarillo",
  "Lila|Purple|Violet|Morado",
  "Orange|Orange|Orange|Naranja",
];
const rand = (n: number) => Math.floor(Math.random() * n);
export function breathing(values: number[], elapsed: number) {
  const total = values.slice(0, 4).reduce((a, b) => a + b);
  const cycle = Math.floor(elapsed / total);
  if (cycle >= values[4]) return null;
  let time = elapsed % total;
  for (let phase = 0; phase < 4; phase++) {
    const length = values[phase];
    if (time < length)
      return {
        cycle,
        phase,
        left: Math.ceil(length - time),
        scale: [time / length, 1, 1 - time / length, 0][phase],
      };
    time -= length;
  }
  return null;
}
export function lab(
  root: HTMLElement,
  language: () => number,
  exit: () => void,
  cue: () => void,
  sound: () => boolean,
  report: () => void,
  tools: { start(): void; finish(): void; reset(): void },
) {
  const tr = (s: string) => s.split("|")[language()];
  const title = () => [
    tr("Atempause|Breathe|Respiration|Respira"),
    "N-back",
    tr("Farbfokus|Color focus|Défi couleur|Foco de color"),
  ];
  const button = (key: string, label: string, style = "primary") =>
    `<button class="${style}" data-lab="${key}">${label}</button>`;
  const cards = () =>
    `<div class="shortcuts">${title()
      .map((name, i) =>
        button("open" + i, icon(["wind", "back", "ink"][i]) + name, "quick"),
      )
      .join("")}</div>`;
  let mode = 0,
    level = 1,
    values = [...presets[0]],
    running = false,
    paused = false,
    elapsed = 0,
    start = 0,
    timer = 0,
    phase = -1;
  let history: number[] = [],
    current = 0,
    word = 0,
    score = 0,
    round = 0,
    feedback = "",
    target = 0;
  const breath = breathGuide(sound);
  const syncAudio = () => {
    if (!running || mode || paused) return;
    const state = breathing(
      values,
      (elapsed + performance.now() - start) / 1000,
    );
    if (state) breath.play(state.phase, state.left);
  };
  const stop = () => {
    breath.release();
    clearInterval(timer);
    running = paused = false;
    elapsed = 0;
    phase = -1;
  };
  function tick() {
    const state = breathing(
      values,
      (elapsed + (paused ? 0 : performance.now() - start)) / 1000,
    );
    if (!state) {
      stop();
      feedback = tr("Geschafft!|Complete!|Terminé !|¡Completado!");
      draw();
      return;
    }
    if (phase !== state.phase) {
      phase = state.phase;
      syncAudio();
    }
    root.querySelector(".breathText")!.textContent = tr(labels[state.phase]);
    root.querySelector(".remaining")!.textContent = state.left + " s";
    root.querySelector(".cycle")!.textContent =
      state.cycle + 1 + " / " + values[4];
    root.querySelector<HTMLElement>(".pulse")!.style.transform =
      "scale(" + (0.53 + 0.47 * state.scale) + ")";
  }
  const dimLabel = () =>
    document.body.classList.contains("quiet")
      ? tr("Aufhellen|Brighten|Éclaircir|Aclarar")
      : tr("Abdunkeln|Dim screen|Tamiser|Atenuar");
  function breathe() {
    if (running)
      return `<div class="night">${button("dim", dimLabel(), "secondary")}</div><small class="cycle"></small><div class="orb"><div class="pulse"></div><div><strong class="breathText" aria-live="polite"></strong><b class="remaining"></b></div></div>
 ${button("pause", paused ? tr("Weiter|Resume|Reprendre|Continuar") : tr("Pause|Pause|Pause|Pausa"))}${button("stop", tr("Beenden|End|Terminer|Finalizar"), "link")}`;
    return `<div class="tools">${button("preset0", "4 · 7 · 8", "secondary")}${button("preset1", "Box · 4 × 4", "secondary")}</div>
 <p>${tr("Dauer in Sekunden|Duration in seconds|Durée en secondes|Duración en segundos")}</p>
 ${values.map((n, i) => `<label class="steps">${tr(labels[i])}<input type="number" inputmode="numeric" min="${i === 1 || i === 3 ? 0 : 1}" max="${i === 4 ? 20 : 30}" step="1" value="${n}" required></label>`).join("")}
 <p>${tr("Atme entspannt. Bei Unwohlsein aufhören.|Breathe comfortably. Stop if uncomfortable.|Respire sans forcer. Arrête en cas de gêne.|Respira sin forzar. Para si te incomoda.")}</p>${button("start", tr("Starten|Start|Démarrer|Empezar"))}`;
  }
  function prompt() {
    if (mode === 1) {
      const past = history[history.length - level];
      current = rand(8);
      if (past !== undefined)
        current = rand(2) ? past : (past + 1 + rand(7)) % 8;
      target = Number(current === past);
    } else {
      const n = level + 3;
      target = rand(n);
      word = rand(5) < level + 1 ? (target + 1 + rand(n - 1)) % n : target;
    }
  }
  const bestKey = () => "bf-best-" + mode + "-" + level;
  const bests = new Map<string, number>();
  function best() {
    const key = bestKey();
    if (bests.has(key)) return bests.get(key)!;
    try {
      const n = Number(localStorage.getItem(key) ?? -1);
      if (Number.isInteger(n) && n >= 0 && n <= 10) return n;
    } catch {}
    return -1;
  }
  function record() {
    const n = Math.max(best(), score);
    bests.set(bestKey(), n);
    try {
      localStorage.setItem(bestKey(), String(n));
    } catch {}
  }
  function challenge() {
    if (!running)
      return `<p>${mode === 1 ? tr("Ist der Buchstabe derselbe wie N Schritte zuvor?|Does the letter match the one N steps back?|Même lettre qu’il y a N étapes ?|¿Es la misma letra que hace N pasos?") : tr("Wähle die Schriftfarbe, nicht das Wort.|Pick the ink color, ignoring the word.|Choisis la couleur de l’encre, ignore le mot.|Elige el color de la tinta, ignora la palabra.")}</p>
 <div class="tools">${[1, 2, 3].map((n) => button("level" + n, mode === 1 ? n + "-back" : tr("Stufe|Level|Niveau|Nivel") + " " + n, n === level ? "active" : "")).join("")}</div>${best() >= 0 ? `<p>${tr("Rekord|Personal best|Record|Récord")} · ${best()}/10</p>` : ""}${button("start", tr("Starten|Start|Démarrer|Empezar"))}`;
    const warm = mode === 1 && history.length < level;
    return `<small>${warm ? tr("Merken|Remember|Mémorise|Memoriza") + " " + (history.length + 1) + "/" + level : round + 1 + " / 10"}</small>
 <div class="stimulus" style="color:${mode === 1 ? "white" : ink[target]}">${mode === 1 ? "BKMRHTXS"[current] : tr(colors[word])}</div>
 ${
   warm
     ? button("warm", tr("Weiter|Next|Suivant|Siguiente"))
     : mode === 1
       ? `<p>${level}-back</p><div class="tools">${button("a0", tr("Anders|Different|Différent|Distinta"), "secondary")}${button("a1", tr("Gleich|Same|Identique|Igual"), "primary")}</div>`
       : `<div class="answers">${colors
           .slice(0, level + 3)
           .map((c, i) => button("a" + i, tr(c), "secondary"))
           .join("")}</div>`
 }`;
  }
  function draw() {
    root.innerHTML = `<section class="panel studio lab">${button("back", "← " + tr("Zurück|Back|Retour|Volver"), "link")}<h2>${title()[mode]}</h2><strong role="status">${feedback}</strong>${mode ? challenge() : breathe()}</section>`;
    root.querySelectorAll("input").forEach(
      (input, i) =>
        (input.onchange = () => {
          if (input.checkValidity()) values[i] = input.valueAsNumber;
        }),
    );
    if (!mode && running) tick();
  }
  function act(key: string) {
    const n = Number(key.slice(-1));
    if (key === "dim") {
      document.body.classList.toggle("quiet");
      root.querySelector(".night button")!.textContent = dimLabel();
      return;
    }
    if (key === "back") {
      stop();
      exit();
      return;
    }
    if (key.startsWith("open")) {
      stop();
      feedback = "";
      mode = n;
      level = 1;
      window.scrollTo(0, 0);
    } else if (key.startsWith("preset")) values = [...presets[n]];
    else if (key.startsWith("level")) {
      level = n;
      feedback = "";
      tools.reset();
    } else if (key === "start") {
      if ([...root.querySelectorAll("input")].some((i) => !i.reportValidity()))
        return;
      feedback = "";
      running = true;
      history = [];
      score = round = 0;
      if (mode) {
        tools.start();
        prompt();
      } else {
        void breath.awake();
        start = performance.now();
        timer = window.setInterval(tick, 100);
      }
    } else if (key === "stop") stop();
    else if (key === "pause") {
      if (!paused) elapsed += performance.now() - start;
      start = performance.now();
      paused = !paused;
      if (paused) breath.release();
      else {
        phase = -1;
        void breath.awake();
      }
    } else if (running && mode) {
      if (key !== "warm") {
        const ok = n === target;
        if (ok) score++;
        feedback = (ok ? "✓ " : "× ") + ++round + " · " + score + "/" + round;
        if (round === 10) {
          running = false;
          feedback = score + " / 10";
          record();
          tools.finish();
          report();
        }
      }
      history.push(current);
      prompt();
      cue();
    }
    draw();
  }
  document.addEventListener("visibilitychange", () => {
    if (document.hidden && !mode && running && !paused) act("pause");
  });
  return {
    draw,
    act,
    cards,
    syncAudio,
    breathing: () => mode === 0 && running,
    topic: () => [9, 5, 6][mode],
  };
}
