import { rooms } from "./room.js";
import { guide } from "./guide.js";
import { lab } from "./lab.js";
import { icon, flower } from "./icons.js";
import { summary, complete, localDay } from "./progress.js";
import { emit, preferences } from "./signals.js";
import { studio } from "./studio.js";
import { labels, languages } from "./lang.js";
import { question, nextLevel } from "./game.js";
const main = document.querySelector("main")!;
const select = document.querySelector("select")!;
const key = "brain-fitness-v1";
let data = {
  lang: Math.max(0, languages.indexOf(navigator.language.slice(0, 2))),
  levels: [1, 1, 1, 1, 1],
  correct: 0,
  total: 0,
  daily: 0,
  date: "",
  history: { days: [] as number[], best: 0, longest: 0 },
};
let temporary = false;
try {
  const saved = JSON.parse(localStorage.getItem(key) || "null");
  if (
    saved &&
    languages[saved.lang] &&
    Array.isArray(saved.levels) &&
    [3, 5].includes(saved.levels.length) &&
    saved.levels.every(
      (x: number) => Number.isInteger(x) && x >= 1 && x <= 10,
    ) &&
    ["total", "daily", "correct"].every((k) => Number.isSafeInteger(saved[k]))
  ) {
    data = saved;
    if (data.levels.length === 3) data.levels.push(1, 1);
    if (
      !Array.isArray(data.history?.days) ||
      !data.history.days.every(Number.isSafeInteger) ||
      !Number.isSafeInteger(data.history.best) ||
      !Number.isSafeInteger(data.history.longest)
    ) {
      const last = new Date(data.date);
      const days = Number.isFinite(last.getTime()) ? [localDay(last)] : [];
      data.history = { days, best: 0, longest: days.length };
    }
  }
} catch {
  temporary = true;
}
function save() {
  try {
    localStorage.setItem(key, JSON.stringify(data));
  } catch {
    temporary = true;
  }
}
const t = (i: number) => labels[i].split("|")[data.lang];
const today = () => new Date().toDateString();
const button = (title: string, action: string, style = "primary") =>
  `<button class="${style}" data-action="${action}">${title}</button>`;
let daily = false,
  game = 0,
  round = 0,
  score = 0,
  results: number[] = [];
let q: ReturnType<typeof question>;
let chosen: number[] = [];
let phase:
  | "room"
  | "lab"
  | "studio"
  | "home"
  | "preview"
  | "play"
  | "feedback"
  | "end" = "home";
let rotation = 0;
select.value = languages[data.lang];
select.onchange = () => {
  data.lang = languages.indexOf(select.value);
  save();
  render();
};
const tools = guide(
  () => data.lang,
  () => {
    if (phase === "room") {
      group.close();
      phase = "home";
      render();
    } else if (phase === "lab") activities.act("back");
    else if (phase === "studio") extra.act("back");
    else {
      phase = "home";
      render();
    }
    window.scrollTo(0, 0);
  },
);
const group = rooms(
  main,
  () => data.lang,
  (topic) => {
    tools.show(topic);
    document.querySelector("footer")!.textContent =
      "Im Raum sehen alle deinen Spitznamen und Punktestand. Der Raum endet nach einer Stunde.|Everyone in the room sees your nickname and score. Rooms expire after one hour.|Les joueurs voient ton pseudo et ton score. La salle expire après une heure.|Todos en la sala ven tu apodo y puntuación. La sala caduca en una hora.".split(
        "|",
      )[data.lang];
  },
);
const extra = studio(
  main,
  () => data.lang,
  () => {
    phase = "home";
    render();
  },
  emit,
  tools,
);
document.querySelector("header i")!.innerHTML = flower;
const activities = lab(
  main,
  () => data.lang,
  () => {
    phase = "home";
    render();
  },
  extra.beep,
  extra.sound,
  () => emit("exercise"),
  tools,
);
extra.onSound(() => {
  if (!activities.breathing()) return false;
  activities.syncAudio();
  return true;
});
const names = (i: number) =>
  i < 3
    ? t(i + 8)
    : [
        "Zahlenfolgen|Sequences|Suites|Series",
        "Fehlende Zahl|Missing number|Nombre manquant|Número oculto",
      ][i - 3].split("|")[data.lang];
main.onchange = (e) => {
  const el = e.target;
  if (el instanceof HTMLSelectElement && el.dataset.level !== undefined) {
    data.levels[Number(el.dataset.level)] = Number(el.value);
    save();
    render();
  }
};
function home() {
  const cards = data.levels
    .map(
      (level, i) =>
        `<div class="practice c${i % 3}">${button(
          `<b class="symbol">${icon(["memory", "focus", "math", "series", "missing"][i])}</b><span><small>${i < 3 ? names(i) : t(10)}</small><strong>${i < 3 ? t(i + 5) : names(i)}</strong></span>`,
          String(i),
          "card c" + (i % 3),
        )}<label>${t(11)} <select aria-label="${names(i)} · ${t(11)}" data-level="${i}">${Array.from({ length: 10 }, (_, k) => `<option ${level === k + 1 ? "selected" : ""}>${k + 1}</option>`).join("")}</select></label></div>`,
    )
    .join("");
  main.innerHTML = `<section class="hero"><small>${data.date === today() ? "✓ " + t(28) : t(0)}</small><h1>${t(1)}</h1><p>${t(2)}</p>${button(t(3) + " →", "daily")}<div class="bloom">${flower}</div></section>
 ${activities.cards()}${group.card()}<h2>${t(4)}</h2><div class="cards">${cards}</div>${extra.cards()}<h2>${t(12)}</h2>
 <section class="stats">${[data.total ? Math.round((data.correct / data.total) * 100) + "%" : "–", data.total, data.daily].map((n, i) => `<div><strong>${n}</strong>${t(13 + i)}</div>`).join("")}</section>${summary(data.history, data.lang)}${preferences(data.lang)}`;
}
function startPrompt() {
  q = question(game, data.levels[game]);
  rotation = Math.floor(Math.random() * 8);
  chosen = [];
  phase = game === 0 ? "preview" : "play";
  render();
}
function answer(n: number) {
  if (phase !== "play" || chosen.includes(n)) return;
  chosen.push(n);
  if (!q.answers.includes(n) || chosen.length === q.answers.length) {
    phase = "feedback";
    if (round === 4 && (!daily || game === 2)) tools.finish();
    if (chosen.every((x) => q.answers.includes(x))) score++;
  }
  render();
}
function advance() {
  if (++round < 5) return startPrompt();
  results.push(score);
  emit("exercise");
  data.levels[game] = nextLevel(data.levels[game], score);
  data.correct += score;
  data.total += 5;
  if (daily && game < 2) {
    save();
    game++;
    score = round = 0;
    return startPrompt();
  }
  if (daily) {
    data.daily++;
    data.history = complete(
      data.history,
      results.reduce((a, b) => a + b, 0),
    );
    emit("daily");
    data.date = today();
  }
  save();
  phase = "end";
  render();
}
function exercise() {
  const preview = phase === "preview",
    done = phase === "feedback";
  const correct = chosen.every((n) => q.answers.includes(n));
  const tiles = q.cells
    .map((n) => {
      const marked = q.answers.includes(n);
      const right = marked && (preview || done || chosen.includes(n));
      const wrong = chosen.includes(n) && !marked;
      const value =
        game === 0
          ? right
            ? "●"
            : wrong
              ? "×"
              : ""
          : game === 1
            ? "↑↗→↘↓↙←↖"[
                (rotation +
                  (data.levels[1] > 6
                    ? marked
                      ? 0
                      : 1 + ((n * 7 + rotation) % (data.levels[1] - 5))
                    : marked
                      ? data.levels[1] < 3
                        ? 2
                        : 1
                      : 0)) %
                  8
              ]
            : n;
      return `<button data-cell="${n}" ${phase !== "play" || chosen.includes(n) ? "disabled" : ""} class="${right ? "right" : wrong ? "wrong" : ""}" aria-label="${t(30)} ${n + 1} ${value}">${value}${done && right ? "✓" : ""}</button>`;
    })
    .join("");
  main.innerHTML = `<section class="panel">${button("← " + t(22), "home", "link")}
 <small>${daily ? t(31) + " " + (game + 1) + "/3 · " : ""}${t(11)} ${data.levels[game]} · ${round + 1}/5</small>
 <progress max="5" value="${round + Number(done)}"></progress>
 <h2>${done ? t(correct ? 24 : 25) : game === 1 && data.levels[1] > 6 ? "◎ " + "↑↗→↘↓↙←↖"[rotation] : game >= 3 ? names(game) : t(game === 0 && !preview ? 21 : 17 + game)}</h2>
 ${game >= 2 ? "<h1 class=problem>" + q.prompt + "</h1>" : ""}
 <div class="grid g${Math.min(2, game)}" style="--size:${q.size}">${tiles}</div>
 ${preview ? button(t(20), "hide") : done ? button(t(23), "next") : game === 0 ? chosen.length + " / " + q.answers.length : ""}</section>`;
}
function render() {
  document.documentElement.lang = languages[data.lang];
  document.querySelector("footer")!.textContent = t(temporary ? 29 : 16);
  extra.settings();
  if (phase === "room") return group.draw();
  tools.show(
    phase === "home"
      ? -1
      : phase === "lab"
        ? activities.topic()
        : phase === "studio"
          ? extra.topic()
          : game,
  );
  if (phase === "end") tools.finish();
  if (phase === "lab") return activities.draw();
  if (phase === "studio") return extra.draw();
  if (phase === "home") home();
  else if (phase === "end")
    main.innerHTML = `<section class="panel"><h2>${t(26)}</h2><h1>${results.reduce((a, b) => a + b, 0)} / ${results.length * 5}</h1>${results.map((r, i) => `<p>${names(daily ? i : game)} · ${r}/5</p>`).join("")}${button(t(27), "home")}</section>`;
  else exercise();
  main.focus({ preventScroll: true });
}
main.onclick = (e) => {
  const b = (e.target as Element).closest("button");
  if (!b || b.disabled) return;
  if (b.dataset.room) {
    if (b.dataset.room === "exit") {
      group.close();
      phase = "home";
      render();
      return;
    }
    phase = "room";
    void group.act(b.dataset.room);
    return;
  }
  if (b.dataset.lab) {
    phase = "lab";
    if (b.dataset.lab.startsWith("open"))
      tools.show([9, 5, 6][Number(b.dataset.lab.slice(-1))]);
    return activities.act(b.dataset.lab);
  }
  if (b.dataset.studio) {
    if (phase === "studio") extra.act(b.dataset.studio);
    else {
      phase = "studio";
      tools.show(b.dataset.studio === "orbit" ? 7 : 8);
      extra.open(b.dataset.studio);
    }
    return;
  }
  if (b.dataset.cell !== undefined) return answer(Number(b.dataset.cell));
  switch (b.dataset.action) {
    case "home":
      phase = "home";
      break;
    case "hide":
      phase = "play";
      break;
    case "next":
      return advance();
    default:
      daily = b.dataset.action === "daily";
      game = daily ? 0 : Number(b.dataset.action);
      round = score = 0;
      results = [];
      tools.start();
      window.scrollTo(0, 0);
      return startPrompt();
  }
  render();
  window.scrollTo(0, 0);
};
render();
if (group.invited) {
  phase = "room";
  group.act("open");
}
emit("ready");
