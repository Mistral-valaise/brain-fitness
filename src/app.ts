import { renderFooter } from "./footer.js";
import {
  DISCIPLINES,
  DOMAIN_LABELS,
  PAIR_SYMBOLS,
  gradeChoice,
  renderStars,
  starRating,
  type DomainId,
} from "./games-extra.js";
import { nextLevel, question, type Prompt } from "./game.js";
import { guide } from "./guide.js";
import { flower, icon } from "./icons.js";
import { lab } from "./lab.js";
import { labels, languages } from "./lang.js";
import { complete, localDay, skillProfile, summary } from "./progress.js";
import { rooms } from "./room.js";
import { emit, preferences } from "./signals.js";
import { studio } from "./studio.js";

const main = document.querySelector("main")!;
const select = document.querySelector("select")!;
const footerEl = document.querySelector("footer")!;
const key = "brain-fitness-v1";

// Core solo-set game IDs: 0..4 (original 5) + 7..11 (5 new Skillz/cognitive games)
const CORE_GAMES = [0, 1, 2, 3, 4, 7, 8, 9, 10, 11] as const;
const levelIndexOf = (gameId: number) =>
  CORE_GAMES.indexOf(gameId as (typeof CORE_GAMES)[number]);

let data = {
  lang: Math.max(0, languages.indexOf(navigator.language.slice(0, 2))),
  levels: Array(CORE_GAMES.length).fill(1) as number[],
  stars: {} as Record<number, number>,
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
    [3, 5, 10].includes(saved.levels.length) &&
    saved.levels.every(
      (x: number) => Number.isInteger(x) && x >= 1 && x <= 10,
    ) &&
    ["total", "daily", "correct"].every((k) => Number.isSafeInteger(saved[k]))
  ) {
    data = {
      ...data,
      ...saved,
      levels: [...saved.levels],
      stars:
        saved.stars && typeof saved.stars === "object" ? { ...saved.stars } : {},
    };
    while (data.levels.length < CORE_GAMES.length) data.levels.push(1);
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

const tr = (s: string) => s.split("|")[data.lang] ?? s.split("|")[0];
const t = (i: number) => tr(labels[i]);
const today = () => new Date().toDateString();
const button = (title: string, action: string, style = "primary") =>
  `<button type="button" class="${style}" data-action="${action}">${title}</button>`;

let daily = false,
  game = 0,
  round = 0,
  score = 0,
  results: number[] = [],
  lastStars = 0,
  domainFilter: "all" | DomainId = "all",
  patternAssist = false,
  schulteWrong = -1,
  schulteMistakes = 0;

let q: Prompt;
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
    footerEl.innerHTML = renderFooter(data.lang, "", "room");
  },
  () => {
    daily = true;
    game = 0;
    round = score = 0;
    results = [];
    tools.start();
    window.scrollTo(0, 0);
    startPrompt();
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

const gameTitle = (id: number) => tr(DISCIPLINES[id]?.names ?? "");

function helpTopicFor(id: number): number {
  if (id >= 7 && id <= 11) return id + 5; // 12..16
  return id;
}

main.onchange = (e) => {
  const el = e.target;
  if (el instanceof HTMLSelectElement && el.dataset.level !== undefined) {
    const idx = levelIndexOf(Number(el.dataset.level));
    if (idx >= 0) {
      data.levels[idx] = Number(el.value);
      save();
      render();
    }
  }
};

function home() {
  const filters: { id: "all" | DomainId; label: string }[] = [
    { id: "all", label: "Alle|All|Tous|Todos" },
    { id: "memory", label: DOMAIN_LABELS.memory },
    { id: "focus", label: DOMAIN_LABELS.focus },
    { id: "logic", label: DOMAIN_LABELS.logic },
    { id: "perception", label: DOMAIN_LABELS.perception },
  ];

  const filterBar = `<div class="domain-tabs" role="tablist" aria-label="${tr("Kategorien|Categories|Catégories|Categorías")}">
    ${filters
      .map(
        (f) =>
          `<button type="button" role="tab" aria-selected="${domainFilter === f.id}" data-filter="${f.id}" class="tab-pill ${domainFilter === f.id ? "active" : ""}">${tr(f.label)}</button>`,
      )
      .join("")}
  </div>`;

  const visibleGames = CORE_GAMES.filter(
    (gid) => domainFilter === "all" || DISCIPLINES[gid].domain === domainFilter,
  );

  const cards = visibleGames
    .map((gid) => {
      const meta = DISCIPLINES[gid];
      const idx = levelIndexOf(gid);
      const level = data.levels[idx] ?? 1;
      const bestStar = data.stars[gid] ?? 0;
      const isNew = gid >= 7;
      return `<div class="practice dom-${meta.domain}">
        ${button(
          `<div class="card-top">
            <b class="symbol">${icon(meta.icon)}</b>
            <div class="card-badges">
              ${isNew ? `<span class="badge-new">${tr("Neu|New|Nouveau|Nuevo")}</span>` : ""}
              ${bestStar > 0 ? renderStars(bestStar) : ""}
            </div>
          </div>
          <div class="card-body">
            <small>${tr(DOMAIN_LABELS[meta.domain])}</small>
            <strong>${tr(meta.names)}</strong>
            <span class="card-desc">${tr(meta.shortDesc)}</span>
          </div>`,
          String(gid),
          "card",
        )}
        <label class="level-pick">${t(11)}
          <select aria-label="${tr(meta.names)} · ${t(11)}" data-level="${gid}">
            ${Array.from({ length: 10 }, (_, k) => `<option ${level === k + 1 ? "selected" : ""}>${k + 1}</option>`).join("")}
          </select>
        </label>
      </div>`;
    })
    .join("");

  main.innerHTML = `<section class="hero">
      <small>${data.date === today() ? "✓ " + t(28) : t(0)}</small>
      <h1>${t(1)}</h1>
      <p>${t(2)}</p>
      ${button(t(3) + " →", "daily")}
      <div class="bloom">${flower}</div>
    </section>
    ${activities.cards()}
    ${group.card()}
    <div class="section-head">
      <h2>${t(4)}</h2>
      ${filterBar}
    </div>
    <div class="cards">${cards}</div>
    ${extra.cards()}
    <h2>${t(12)}</h2>
    <section class="stats">${[data.total ? Math.round((data.correct / data.total) * 100) + "%" : "–", data.total, data.daily].map((n, i) => `<div><strong>${n}</strong>${t(13 + i)}</div>`).join("")}</section>
    ${skillProfile(data.levels, data.stars, data.lang)}
    ${summary(data.history, data.lang)}
    ${preferences(data.lang)}`;
}

function startPrompt() {
  const idx = levelIndexOf(game);
  const lv = idx >= 0 ? data.levels[idx] : 1;
  q = question(game, lv);
  rotation = Math.floor(Math.random() * 8);
  chosen = [];
  schulteWrong = -1;
  schulteMistakes = 0;
  phase = game === 0 || game === 8 || game === 11 ? "preview" : "play";
  render();
}

function finishChallenge(ok: boolean) {
  phase = "feedback";
  if (round === 4 && (!daily || game === 2)) tools.finish();
  if (ok) score++;
  extra.beep();
  render();
}

function answer(n: number) {
  if (phase !== "play") return;

  // Schulte Grid: sequential tap 1..N (or N..1)
  if (game === 7 && q.numbers) {
    const expectedNum =
      q.dir === -1 ? q.numbers.length - chosen.length : chosen.length + 1;
    if (q.numbers[n] === expectedNum) {
      schulteWrong = -1;
      chosen.push(n);
      if (chosen.length === q.numbers.length) {
        finishChallenge(schulteMistakes === 0);
      } else {
        extra.beep();
        render();
      }
    } else {
      schulteWrong = n;
      schulteMistakes++;
      render();
    }
    return;
  }

  // Spatial Trail (ordered recall)
  if (game === 8) {
    if (chosen.includes(n)) return;
    chosen.push(n);
    const expectedAtStep = q.answers[chosen.length - 1];
    if (n !== expectedAtStep || chosen.length === q.answers.length) {
      finishChallenge(gradeChoice(chosen, q.answers, true));
    } else {
      extra.beep();
      render();
    }
    return;
  }

  // Memory Pairs (unordered 2-tile recall)
  if (game === 11) {
    if (chosen.includes(n)) return;
    chosen.push(n);
    if (!q.answers.includes(n) || chosen.length === q.answers.length) {
      finishChallenge(gradeChoice(chosen, q.answers, false));
    } else {
      extra.beep();
      render();
    }
    return;
  }

  // Standard games 0..4, 9 (Color Shade), 10 (Reflex Go/No-Go)
  if (chosen.includes(n)) return;
  chosen.push(n);
  if (!q.answers.includes(n) || chosen.length === q.answers.length) {
    finishChallenge(gradeChoice(chosen, q.answers, false));
  } else {
    render();
  }
}

function advance() {
  if (++round < 5) return startPrompt();
  results.push(score);
  emit("exercise");
  const idx = levelIndexOf(game);
  if (idx >= 0) {
    data.levels[idx] = nextLevel(data.levels[idx], score);
  }
  const earnedStars = starRating(score, 5, tools.elapsedMs());
  lastStars = earnedStars;
  data.stars[game] = Math.max(data.stars[game] ?? 0, earnedStars);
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
  const lv = data.levels[levelIndexOf(game)] ?? 1;
  const correct =
    game === 7
      ? chosen.length === (q.numbers?.length ?? 0) && schulteMistakes === 0
      : gradeChoice(chosen, q.answers, Boolean(q.ordered));

  let heading = "";
  let body = "";

  if (game === 7 && q.numbers) {
    const nextNum =
      q.dir === -1 ? q.numbers.length - chosen.length : chosen.length + 1;
    heading = done
      ? correct
        ? t(24)
        : tr(
            `${schulteMistakes} Fehler – nächstes Mal fehlerfrei!|${schulteMistakes} mistake(s) – aim for clean run!|${schulteMistakes} erreur(s) – vise le sans-faute !|${schulteMistakes} error(es) – ¡inténtalo sin fallos!`,
          )
      : `${q.prompt} · ${tr("Nächste|Next|Suivant|Siguiente")}: ${nextNum}`;
    const tiles = q.numbers
      .map((num, idx) => {
        const hit = chosen.includes(idx);
        const wrong = schulteWrong === idx;
        return `<button type="button" data-cell="${idx}" ${done || hit ? "disabled" : ""} class="${hit ? "right" : wrong ? "wrong" : ""}" aria-label="${num}">${num}</button>`;
      })
      .join("");
    body = `<div class="grid g-schulte" style="--size:${q.size}">${tiles}</div>`;
  } else if (game === 8 && q.path) {
    heading = done
      ? t(correct ? 24 : 25)
      : preview
        ? tr("Merke dir die Reihenfolge!|Remember the sequence!|Mémorise l’ordre !|¡Memoriza el orden!")
        : q.reverse
          ? tr("↺ Tippe den Pfad rückwärts ab!|↺ Tap the path in reverse!|↺ Touche le parcours à l’envers !|↺ ¡Toca la ruta al revés!")
          : tr("→ Tippe den Pfad in Reihenfolge ab!|→ Tap the path in order!|→ Touche le parcours dans l’ordre !|→ ¡Toca la ruta en orden!");
    const tiles = q.cells
      .map((n) => {
        const orderArr = preview ? q.path! : done ? q.answers : chosen;
        const pos = orderArr.indexOf(n);
        const isHit = pos >= 0;
        const isWrong = !preview && chosen.includes(n) && q.answers[chosen.indexOf(n)] !== n;
        const cls = isWrong ? "wrong" : isHit ? "right" : "";
        return `<button type="button" data-cell="${n}" ${phase !== "play" || chosen.includes(n) ? "disabled" : ""} class="${cls}" aria-label="${t(30)} ${n + 1}">${isHit ? pos + 1 : ""}</button>`;
      })
      .join("");
    body = `<div class="grid g0" style="--size:${q.size}">${tiles}</div>
      ${preview ? button(tr("Pfad verdecken & starten|Hide path & start|Masquer et démarrer|Ocultar y empezar"), "hide") : !done ? `<p class="muted">${chosen.length} / ${q.answers.length}</p>` : ""}`;
  } else if (game === 9) {
    heading = done
      ? t(correct ? 24 : 25)
      : tr("Finde das abweichende Farbfeld!|Spot the different shade!|Trouve la nuance différente !|¡Encuentra el matiz distinto!");
    const tiles = q.cells
      .map((n) => {
        const isOdd = n === q.oddIndex;
        const bg = isOdd ? q.oddColor : q.baseColor;
        const wrong = chosen.includes(n) && !isOdd;
        const mark = done && isOdd ? "✓" : wrong ? "×" : patternAssist ? (isOdd ? "◆" : "●") : "";
        return `<button type="button" data-cell="${n}" ${done ? "disabled" : ""} class="shade-tile ${done && isOdd ? "shade-hit" : wrong ? "shade-miss" : ""}" style="background:${bg}" aria-label="${t(30)} ${n + 1}">${mark}</button>`;
      })
      .join("");
    body = `<div class="grid g-shade" style="--size:${q.size}">${tiles}</div>
      ${!done ? `<button type="button" class="ghost-btn small-btn" data-action="assist">${patternAssist ? "✓ " : ""}${tr("Muster-Hilfe|Pattern assist|Aide motif|Ayuda patrón")}</button>` : ""}`;
  } else if (game === 10) {
    const isGo = Boolean(q.go);
    const cueCls = isGo ? "cue-go" : q.cueKind === 2 ? "cue-decoy" : "cue-stop";
    const cueText = isGo
      ? tr("JETZT!|GO!|GO !|¡YA!")
      : tr("STOPP!|STOP!|STOP !|¡ALTO!");
    heading = done
      ? t(correct ? 24 : 25)
      : tr("Reaktion & Impulskontrolle|Reflex & impulse control|Réflexe et contrôle|Reflejo y control");
    body = `<div class="reflex-stage">
      <div class="reflex-cue ${cueCls}">${isGo ? "⚡" : "✋"} <strong>${cueText}</strong></div>
      <div class="tools reflex-btns">
        <button type="button" data-cell="1" ${done ? "disabled" : ""} class="primary ${done && q.answers[0] === 1 ? "right" : chosen.includes(1) && !correct ? "wrong" : ""}">⚡ ${tr("JETZT tippen|Tap GO|Touche GO|Tocar YA")}</button>
        <button type="button" data-cell="0" ${done ? "disabled" : ""} class="secondary ${done && q.answers[0] === 0 ? "right" : chosen.includes(0) && !correct ? "wrong" : ""}">✋ ${tr("STOPP / Halten|STOP / Hold|STOP / Retenir|ALTO / Frenar")}</button>
      </div>
    </div>`;
  } else if (game === 11 && q.symbols) {
    const targetSym = PAIR_SYMBOLS[q.targetSymbol ?? 0];
    heading = done
      ? t(correct ? 24 : 25)
      : preview
        ? tr("Merke dir alle Symbol-Paare!|Memorize all symbol pairs!|Mémorise les paires !|¡Memoriza los pares!")
        : `${tr("Finde das Paar|Find the pair|Trouve la paire|Encuentra el par")}: <span class="target-sym">${icon(targetSym, 26)}</span>`;
    const tiles = q.cells
      .map((n) => {
        const marked = q.answers.includes(n);
        const reveal = preview || done || chosen.includes(n);
        const right = marked && (done || chosen.includes(n));
        const wrong = chosen.includes(n) && !marked;
        const symName = PAIR_SYMBOLS[q.symbols![n]];
        return `<button type="button" data-cell="${n}" ${phase !== "play" || chosen.includes(n) ? "disabled" : ""} class="pair-tile ${right ? "right" : wrong ? "wrong" : ""}" aria-label="${t(30)} ${n + 1}">${reveal ? icon(symName, 26) : "?"}</button>`;
      })
      .join("");
    body = `<div class="grid g-pairs" style="--size:${q.cols ?? q.size}">${tiles}</div>
      ${preview ? button(tr("Karten verdecken|Flip cards|Retourner les cartes|Ocultar cartas"), "hide") : !done ? `<p class="muted">${chosen.length} / 2</p>` : ""}`;
  } else {
    // Original 5 games (0..4) — preserve exact data attributes & test compatibility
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
                    (lv > 6
                      ? marked
                        ? 0
                        : 1 + ((n * 7 + rotation) % (lv - 5))
                      : marked
                        ? lv < 3
                          ? 2
                          : 1
                        : 0)) %
                    8
                ]
              : n;
        return `<button type="button" data-cell="${n}" ${phase !== "play" || chosen.includes(n) ? "disabled" : ""} class="${right ? "right" : wrong ? "wrong" : ""}" aria-label="${t(30)} ${n + 1} ${value}">${value}${done && right ? "✓" : ""}</button>`;
      })
      .join("");
    heading = done
      ? t(correct ? 24 : 25)
      : game === 1 && lv > 6
        ? "◎ " + "↑↗→↘↓↙←↖"[rotation]
        : game >= 3
          ? gameTitle(game)
          : t(game === 0 && !preview ? 21 : 17 + game);
    body = `${game >= 2 ? "<h1 class=problem>" + q.prompt + "</h1>" : ""}
      <div class="grid g${Math.min(2, game)}" style="--size:${q.size}">${tiles}</div>
      ${preview ? button(t(20), "hide") : !done && game === 0 ? `<p class="muted">${chosen.length} / ${q.answers.length}</p>` : ""}`;
  }

  main.innerHTML = `<section class="panel">
    ${button("← " + t(22), "home", "link")}
    <small>${daily ? t(31) + " " + (game + 1) + "/3 · " : ""}${t(11)} ${lv} · ${round + 1}/5</small>
    <progress max="5" value="${round + Number(done)}"></progress>
    <h2>${heading}</h2>
    ${body}
    ${done ? button(t(23), "next") : ""}
  </section>`;
}

function render() {
  document.documentElement.lang = languages[data.lang];
  footerEl.innerHTML = renderFooter(
    data.lang,
    t(temporary ? 29 : 16),
    phase === "room" ? "room" : "solo",
  );
  extra.settings();
  if (phase === "room") return group.draw();
  tools.show(
    phase === "home"
      ? -1
      : phase === "lab"
        ? activities.topic()
        : phase === "studio"
          ? extra.topic()
          : helpTopicFor(game),
  );
  if (phase === "end") tools.finish();
  if (phase === "lab") return activities.draw();
  if (phase === "studio") return extra.draw();
  if (phase === "home") home();
  else if (phase === "end") {
    const totalScore = results.reduce((a, b) => a + b, 0);
    const totalMax = results.length * 5;
    const endStars = daily
      ? starRating(totalScore, totalMax, tools.elapsedMs())
      : lastStars;
    main.innerHTML = `<section class="panel end-panel">
      <h2>${t(26)}</h2>
      <div class="end-stars">${renderStars(endStars)}</div>
      <h1>${totalScore} / ${totalMax}</h1>
      ${results.map((r, i) => `<p>${gameTitle(daily ? i : game)} · ${r}/5</p>`).join("")}
      <div class="end-actions">
        ${button(tr("Nochmal spielen|Play again|Rejouer|Jugar otra vez"), daily ? "daily" : String(game), "secondary")}
        ${button(t(27), "home")}
      </div>
    </section>`;
  } else {
    exercise();
  }
  main.focus({ preventScroll: true });
}

main.onclick = (e) => {
  const b = (e.target as Element).closest("button");
  if (!b || b.disabled) return;
  if (b.dataset.filter) {
    domainFilter = b.dataset.filter as "all" | DomainId;
    render();
    return;
  }
  if (b.dataset.room) {
    if (b.dataset.room === "exit") {
      group.close();
      phase = "home";
      render();
      return;
    }
    if (b.dataset.room === "solo") {
      group.act("solo");
      return;
    }
    phase = "room";
    group.act(b.dataset.room);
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
    case "assist":
      patternAssist = !patternAssist;
      break;
    case "next":
      return advance();
    default:
      if (!b.dataset.action) return;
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

const hasRoomSession = (() => {
  try {
    return (
      !!document.querySelector('meta[name="bf-rooms"]') &&
      Boolean(sessionStorage.getItem("bf-room-session-v1"))
    );
  } catch {
    return false;
  }
})();

if (group.invited || hasRoomSession) {
  phase = "room";
  group.act("open");
}

emit("ready");
