import {
  AVATAR_PART_LABELS,
  AVATAR_PART_NAMES,
  type AvatarPart,
  type AvatarParts,
  differentRandomAvatar,
  renderAvatarSvg,
  stepAvatarPart,
} from "./avatar.js";
import { esc, formatTime, showToast } from "./dom.js";
import { DISCIPLINES, PAIR_SYMBOLS } from "./games-extra.js";
import { icon } from "./icons.js";
import { colors, ink } from "./lab.js";
import { labels } from "./lang.js";
import { renderPodium } from "./podium.js";
import {
  cleanNickname,
  isValidNickname,
  loadProfile,
  saveProfile,
} from "./profile.js";
import { renderQrSvg } from "./qr.js";

type Player = {
  id: string;
  name: string;
  avatar: AvatarParts;
  role: "player" | "spectator";
  host: boolean;
  points: number;
  correct: number;
  total: number;
  sessionCorrect: number;
  sessionTotal: number;
  sessionPoints: number;
  sessionDone: boolean;
  sessionScores: number[];
  ms: number | null;
  level: number;
};

type RoomSettings = {
  playlist: number[];
  difficulty: "easy" | "medium" | "hard" | "progressive";
  questionsPerGame: 5 | 8 | 10;
  scoring: "points" | "classic";
  maxPlayers: number;
  locked: boolean;
  hasPassword: boolean;
};

type Task = {
  level: number;
  turn: number;
  totalTurns: number;
  warm?: boolean;
  letter?: number;
  marks?: number[];
  countNeeded?: number;
  cells?: number[];
  size?: number;
  cols?: number;
  target?: number;
  arrows?: number[];
  prompt?: string;
  word?: number;
  color?: number;
  colorCount?: number;
  // Schulte
  numbers?: number[];
  dir?: 1 | -1;
  // Trail
  path?: number[];
  pathLength?: number;
  reverse?: boolean;
  // Shade
  baseColor?: string;
  oddColor?: string;
  oddIndex?: number;
  // Reflex
  go?: boolean;
  cueKind?: number;
  windowMs?: number;
  // Pairs
  symbols?: number[];
  targetSymbol?: number;
};

type RoomSnapshot = {
  code: string;
  token: string;
  selfId: string;
  host: boolean;
  role: "player" | "spectator";
  phase: "lobby" | "countdown" | "playing" | "intermission" | "results";
  run: number;
  sessionIndex: number;
  game: number;
  step: number;
  elapsed: number;
  intermissionLeft: number;
  started: boolean;
  settings: RoomSettings;
  task: Task | null;
  players: Player[];
};

const SESSION_KEY = "bf-room-session-v1";
// A server SSE ping cannot prove that the browser is still reachable.
const ROOM_PRESENCE_POLL_MS = 30_000;
const RETRY_COOLDOWN_DEFAULT_SEC = 3;
const RETRY_COOLDOWN_MIN_MS = 1000;
const RETRY_COOLDOWN_MAX_MS = 3000;
const DRAINING_NOTICE =
  "Kurzes Update läuft – neue Räume sind gleich wieder möglich|Brief update in progress – new rooms will be available shortly|Mise à jour en cours – nouvelles salles bientôt disponibles|Actualización en curso – nuevas salas disponibles pronto";
const ARROWS = "↑↗→↘↓↙←↖";
const PRESETS: { id: string; label: string; playlist: number[] }[] = [
  {
    id: "quick",
    label: "Schnell-Mix (3)|Quick Mix (3)|Mix rapide (3)|Mix rápido (3)",
    playlist: [2, 7, 9],
  },
  {
    id: "decathlon",
    label: "Gehirn-Mix (5)|Brain Mix (5)|Défi complet (5)|Desafío (5)",
    playlist: [0, 2, 7, 8, 11],
  },
  {
    id: "focus",
    label: "Fokus-Sprint (3)|Focus Sprint (3)|Sprint focus (3)|Sprint foco (3)",
    playlist: [1, 6, 10],
  },
  {
    id: "single",
    label: "Einzelspiel (1)|Single game (1)|Jeu unique (1)|Un juego (1)",
    playlist: [2],
  },
];

function estimateMinutes(settings: RoomSettings): number {
  const secPerQ = settings.difficulty === "hard" ? 13 : 10;
  const totalSec =
    settings.playlist.length * (settings.questionsPerGame * secPerQ + 10);
  return Math.max(1, Math.round(totalSec / 60));
}

export function rooms(
  root: HTMLElement,
  language: () => number,
  show: (topic: number) => void,
  onSolo?: () => void,
) {
  const tr = (s: string) => s.split("|")[language()] ?? s.split("|")[0];
  const t = (i: number) => tr(labels[i]);
  const available = !!document.querySelector('meta[name="bf-rooms"]');
  const invitation = () =>
    /^#room=([A-Za-z0-9_-]{4,24})$/.exec(location.hash)?.[1]?.toUpperCase();

  const gameName = (id: number) => tr(DISCIPLINES[id]?.names ?? "???");

  let profile = loadProfile();
  let room: RoomSnapshot | undefined;
  let active = false;
  let busy = false;
  let inflightAnswerKey = "";
  let polling = false;
  let epoch = 0;
  let joinCode = invitation() ?? "";
  let joinPassword = "";
  let needsPassword = false;
  let passwordDraft = "";
  let patternAssist = false;
  let selected: number[] = [];
  let schulteProgress: number[] = [];
  let schulteWrong = -1;
  let reflexTimer: ReturnType<typeof setTimeout> | undefined;
  let streamAbort: AbortController | undefined;
  let streamConnected = false;
  let draining = false;
  let retryUntil = 0;
  let retryTickTimer: ReturnType<typeof setInterval> | undefined;
  let retryUnlockTimer: ReturnType<typeof setTimeout> | undefined;
  let pollTimer: ReturnType<typeof setInterval> | undefined;
  let lastRoomRequestAt = 0;

  const link = () =>
    location.origin + location.pathname + "#room=" + room!.code;

  function saveSession(code: string, token: string) {
    try {
      sessionStorage.setItem(SESSION_KEY, JSON.stringify({ code, token }));
    } catch {}
  }

  function clearSession() {
    try {
      sessionStorage.removeItem(SESSION_KEY);
    } catch {}
  }

  function loadSession(): { code: string; token: string } | null {
    try {
      const raw = JSON.parse(sessionStorage.getItem(SESSION_KEY) || "null");
      if (raw && typeof raw.code === "string" && typeof raw.token === "string")
        return raw;
    } catch {}
    return null;
  }

  function stopStream() {
    if (streamAbort) {
      streamAbort.abort();
      streamAbort = undefined;
    }
    streamConnected = false;
  }

  function clearReflexTimer() {
    if (reflexTimer) {
      clearTimeout(reflexTimer);
      reflexTimer = undefined;
    }
  }

  function clearMaintenanceTimers() {
    if (retryTickTimer) {
      clearInterval(retryTickTimer);
      retryTickTimer = undefined;
    }
    if (retryUnlockTimer) {
      clearTimeout(retryUnlockTimer);
      retryUnlockTimer = undefined;
    }
  }

  function clearMaintenance() {
    clearMaintenanceTimers();
    draining = false;
    retryUntil = 0;
  }

  function retryRemainingSec(): number {
    if (!draining || retryUntil <= 0) return 0;
    const rem = retryUntil - Date.now();
    return rem > 0 ? Math.ceil(rem / 1000) : 0;
  }

  function syncMaintenanceControls() {
    const rem = retryRemainingSec();
    const locked = draining && rem > 0;
    const retryBtn = root.querySelector<HTMLButtonElement>(
      '[data-testid="maintenance-retry"]',
    );
    if (retryBtn) {
      const disabled = locked || busy;
      retryBtn.disabled = disabled;
      retryBtn.setAttribute("aria-disabled", String(disabled));
      const label = tr("Erneut versuchen|Retry|Réessayer|Reintentar");
      retryBtn.textContent = locked ? `${label} (${rem}s)` : label;
    }
    const createBtn = root.querySelector<HTMLButtonElement>(
      '[data-testid="create-room"]',
    );
    if (createBtn) {
      createBtn.disabled = locked || busy;
    }
  }

  function enterMaintenance(retryAfterSec?: unknown) {
    clearMaintenanceTimers();
    draining = true;
    const rawSec =
      typeof retryAfterSec === "number" && Number.isFinite(retryAfterSec)
        ? retryAfterSec
        : RETRY_COOLDOWN_DEFAULT_SEC;
    const cooldownMs = Math.min(
      RETRY_COOLDOWN_MAX_MS,
      Math.max(RETRY_COOLDOWN_MIN_MS, Math.round(rawSec * 1000)),
    );
    retryUntil = Date.now() + cooldownMs;
    const ticket = epoch;
    retryTickTimer = setInterval(() => {
      if (!active || !draining || ticket !== epoch) {
        clearMaintenanceTimers();
        return;
      }
      if (Date.now() >= retryUntil) {
        retryUntil = 0;
        clearMaintenanceTimers();
      }
      syncMaintenanceControls();
    }, 250);
    retryUnlockTimer = setTimeout(() => {
      if (ticket !== epoch) return;
      retryUntil = 0;
      clearMaintenanceTimers();
      if (active && draining) syncMaintenanceControls();
    }, cooldownMs + 25);
  }

  function stopPollTimer() {
    if (pollTimer) {
      clearInterval(pollTimer);
      pollTimer = undefined;
    }
  }

  function startPollTimer() {
    if (pollTimer) return;
    pollTimer = setInterval(() => {
      if (!active || !room) return;
      if (
        !streamConnected ||
        room.phase === "countdown" ||
        room.phase === "intermission" ||
        performance.now() - lastRoomRequestAt >= ROOM_PRESENCE_POLL_MS
      ) {
        void request("poll");
      }
      if (streamConnected && room.phase === "playing") {
        // Lightweight local clock tick between server pushes
        room.elapsed += 1000;
        const clock = root.querySelector("#elapsed");
        if (clock) clock.textContent = formatTime(room.elapsed);
      }
    }, 1000);
  }

  async function api(action: string, data: object = {}) {
    lastRoomRequestAt = performance.now();
    const res = await fetch("/room", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      cache: "no-store",
      credentials: "omit",
      referrerPolicy: "no-referrer",
      keepalive: action === "leave",
      signal: AbortSignal.timeout(6000),
      body: JSON.stringify({
        action,
        code: room?.code ?? (joinCode || invitation()),
        token: room?.token,
        step: room?.step,
        run: room?.run,
        sessionIndex: room?.sessionIndex,
        ...data,
      }),
    });
    if (res.status === 429) return { error: "rate_limited" };
    if (res.status === 503) {
      const headerRetry = Number(res.headers.get("Retry-After"));
      let body: { error?: unknown; retryAfterSec?: unknown } | null = null;
      try {
        body = await res.json();
      } catch {}
      if (body && body.error === "draining") {
        const retryAfterSec =
          typeof body.retryAfterSec === "number" &&
          Number.isFinite(body.retryAfterSec)
            ? body.retryAfterSec
            : Number.isFinite(headerRetry) && headerRetry > 0
              ? headerRetry
              : undefined;
        return retryAfterSec !== undefined
          ? { error: "draining", retryAfterSec }
          : { error: "draining" };
      }
      return { error: "unavailable" };
    }
    if (!res.ok) return { error: "unavailable" };
    return res.json();
  }

  function startStream(code: string, token: string) {
    stopStream();
    const ctrl = new AbortController();
    streamAbort = ctrl;

    void (async () => {
      try {
        const res = await fetch("/room/stream", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          cache: "no-store",
          credentials: "omit",
          referrerPolicy: "no-referrer",
          signal: ctrl.signal,
          body: JSON.stringify({ code, token }),
        });
        if (!res.ok || !res.body) {
          streamConnected = false;
          return;
        }
        streamConnected = true;
        const reader = res.body.getReader();
        const decoder = new TextDecoder();
        let buffer = "";
        while (true) {
          const { done, value } = await reader.read();
          if (done || !active || streamAbort !== ctrl) break;
          buffer += decoder.decode(value, { stream: true });
          const frames = buffer.split("\n\n");
          buffer = frames.pop() ?? "";
          for (const frame of frames) {
            const line = frame
              .split("\n")
              .find((l) => l.startsWith("data: "));
            if (!line) continue;
            try {
              const payload = JSON.parse(line.slice(6));
              if (!active || streamAbort !== ctrl) return;
              applySnapshot(payload, true);
            } catch {}
          }
        }
      } catch {
        // Stream aborted or disconnected; fallback poll interval keeps state fresh.
      } finally {
        if (streamAbort === ctrl) {
          streamAbort = undefined;
          streamConnected = false;
        }
      }
    })();
  }

  function close() {
    clearReflexTimer();
    clearMaintenance();
    stopPollTimer();
    stopStream();
    if (room) void api("leave").catch(() => {});
    lastRoomRequestAt = 0;
    clearSession();
    if (invitation()) history.replaceState(null, "", location.pathname);
    active = busy = polling = false;
    inflightAnswerKey = "";
    room = undefined;
    selected = [];
    schulteProgress = [];
    schulteWrong = -1;
    needsPassword = false;
    joinPassword = "";
    epoch++;
    notify("");
  }

  function topicForRoom(): number {
    if (!room || room.phase === "lobby" || room.phase === "results") return 10;
    const g = room.game;
    if (g === 0) return 11;
    if (g >= 7 && g <= 11) return g + 5; // 12..16
    return g;
  }

  const btn = (action: string, label: string, style = "primary", extra = "") =>
    `<button type="button" data-room="${action}" class="${style}" ${extra}>${label}</button>`;

  function card() {
    if (!available) return "";
    return `<section class="room-cta-card">
      <div class="room-cta-head">
        <div class="room-cta-avatar">${renderAvatarSvg(profile.avatar, 54, profile.name || "Avatar")}</div>
        <div>
          <small>${tr("Live-Multiplayer · 2–8 Spieler|Live multiplayer · 2–8 players|Multijoueur live · 2–8 joueurs|Multijugador · 2–8 jugadores")}</small>
          <h3>${tr("Gemeinsam im Trainingsraum spielen|Train together in a live room|Jouer ensemble en salle|Entrena en grupo en directo")}</h3>
          <p>${tr("Wähle 1–6 Spiele als Session-Playlist, teile Code oder QR-Code und kämpfe ums Siegerpodium.|Pick 1–6 games as a session playlist, share code or QR and compete for the podium.|Choisis 1 à 6 jeux, partage le code ou QR et monte sur le podium.|Elige 1–6 juegos, comparte el código o QR y sube al podio.")}</p>
        </div>
      </div>
      <div class="room-cta-actions">
        ${btn("open", icon("plus", 18) + " " + tr("Trainingsraum öffnen|Open training room|Ouvrir une salle|Abrir sala"), "primary")}
      </div>
    </section>`;
  }

  function renderIdentityCard(): string {
    const partControls = AVATAR_PART_NAMES.map(
      (part) => `<div class="av-stepper">
        <button type="button" class="av-step" data-room="av-prev-${part}" aria-label="${tr(AVATAR_PART_LABELS[part])} −">‹</button>
        <span>${tr(AVATAR_PART_LABELS[part])}</span>
        <button type="button" class="av-step" data-room="av-next-${part}" aria-label="${tr(AVATAR_PART_LABELS[part])} +">›</button>
      </div>`,
    ).join("");

    return `<div class="identity-card" data-testid="identity-card">
      <div class="identity-top">
        <div class="av-preview-wrap">
          ${renderAvatarSvg(profile.avatar, 86, profile.name || "Avatar")}
          <button type="button" class="av-dice" data-room="av-random" title="${tr("Zufälliger Avatar|Random avatar|Avatar aléatoire|Avatar aleatorio")}" aria-label="${tr("Zufälliger Avatar|Random avatar|Avatar aléatoire|Avatar aleatorio")}">${icon("dice", 18)}</button>
        </div>
        <div class="identity-name-field">
          <label for="nickname">${tr("Spitzname|Nickname|Pseudo|Apodo")}</label>
          <input id="nickname" autocomplete="off" maxlength="20" value="${esc(profile.name)}" placeholder="${tr("Dein Name…|Your name…|Ton pseudo…|Tu apodo…")}">
        </div>
      </div>
      <div class="av-grid">${partControls}</div>
    </div>`;
  }

  function renderMaintenancePanel(): string {
    if (!draining || room) return "";
    const rem = retryRemainingSec();
    const locked = rem > 0;
    const disabled = locked || busy;
    const retryLabel = tr("Erneut versuchen|Retry|Réessayer|Reintentar");
    const retryText = locked ? `${retryLabel} (${rem}s)` : retryLabel;
    const soloLabel = tr("Solo spielen|Play solo|Jouer en solo|Jugar solo");
    return `<div class="maintenance-panel" role="region" aria-live="polite" aria-label="${tr("Wartungshinweis|Maintenance notice|Avis de maintenance|Aviso de mantenimiento")}" data-testid="maintenance-panel">
      <h3>${tr("Kurzes Update läuft|Brief update in progress|Mise à jour en cours|Actualización en curso")}</h3>
      <p>${tr("Neue Räume sind gleich wieder möglich. Laufende Räume spielen normal weiter – du kannst es gleich erneut versuchen oder solo trainieren.|New rooms will be available shortly. Active rooms continue uninterrupted – retry in a moment or train solo now.|Nouvelles salles bientôt disponibles. Les salles en cours continuent – réessaie dans un instant ou entraîne-toi en solo.|Nuevas salas disponibles pronto. Las salas activas siguen con normalidad – reintenta en un momento o entrena en solitario.")}</p>
      <div class="maintenance-actions">
        ${btn(
          "retry-create",
          retryText,
          "primary",
          `data-testid="maintenance-retry"${disabled ? ' disabled aria-disabled="true"' : ""}`,
        )}
        ${btn("solo", soloLabel, "secondary", 'data-testid="maintenance-solo"')}
      </div>
    </div>`;
  }

  function renderEntry(): string {
    const invited = Boolean(invitation());
    const codeVal = esc(joinCode || invitation() || "");
    const createDisabled = draining && retryRemainingSec() > 0 ? " disabled" : "";
    const pwdField = needsPassword
      ? `<div class="field-row">
          <label for="join-password">${icon("lock", 15)} ${tr("Raum-Passwort|Room password|Mot de passe|Contraseña")}</label>
          <input id="join-password" type="password" maxlength="32" value="${esc(joinPassword)}" placeholder="${tr("Passwort eingeben…|Enter password…|Mot de passe…|Contraseña…")}">
        </div>`
      : "";

    if (invited) {
      return `<div class="entry-stack">
        ${renderIdentityCard()}
        <div class="invite-badge">${tr("Einladung für Raum|Invited to room|Invitation pour la salle|Invitación a la sala")} <strong>${codeVal}</strong></div>
        ${pwdField}
        ${btn("join-code", icon("arrowRight", 18) + " " + tr("Raum beitreten|Join room|Rejoindre la salle|Unirse a la sala"), "primary full-btn")}
      </div>`;
    }

    return `<div class="entry-stack">
      ${renderIdentityCard()}
      ${btn("create", icon("plus", 18) + " " + tr("Raum erstellen|Create room|Créer une salle|Crear sala"), "primary full-btn", `data-testid="create-room"${createDisabled}`)}
      <div class="or-divider"><span>${tr("ODER|OR|OU|O")}</span></div>
      <div class="join-code-box">
        <label for="join-code-input">${tr("Mit Code beitreten|Join with code|Rejoindre avec un code|Unirse con código")}</label>
        <div class="join-code-row">
          <input id="join-code-input" class="code-input" maxlength="6" autocomplete="off" spellcheck="false" value="${codeVal}" placeholder="ABC234" data-testid="join-code-input">
          ${btn("join-code", icon("arrowRight", 18) + " " + tr("Beitreten|Join|Rejoindre|Unirse"), "secondary", 'data-testid="join-code-submit"')}
        </div>
        ${pwdField}
      </div>
    </div>`;
  }

  function renderInviteCard(r: RoomSnapshot): string {
    const shareUrl = link();
    const mins = estimateMinutes(r.settings);
    const qr = renderQrSvg(
      shareUrl,
      `${tr("QR-Code für Raum|QR code for room|QR code salle|Código QR sala")} ${r.code}`,
      108,
    );
    return `<div class="lobby-card invite-card">
      <div class="invite-top">
        <div>
          <span class="meta-cap">${tr("Raumcode|Room code|Code de salle|Código de sala")}</span>
          <div class="big-code" data-testid="room-code">${esc(r.code)}</div>
          <p class="muted">${tr("Teile Code, Link oder QR-Code, um andere einzuladen.|Share code, link or QR code to invite others.|Partage le code, lien ou QR code pour inviter.|Comparte el código, enlace o QR para invitar.")}</p>
          <p class="est-duration">⏱ ${tr("Geschätzte Dauer|Estimated duration|Durée estimée|Duración estimada")}: ~${mins} ${tr("Min.|min|min|min")}</p>
        </div>
        <div class="qr-box">${qr}</div>
      </div>
      <div class="invite-link-row">
        <input id="invite" readonly aria-label="Link" value="${esc(shareUrl)}">
        ${btn("copy", icon("copy", 16) + " " + tr("Link kopieren|Copy link|Copier|Copiar"), "primary", 'data-testid="copy-link"')}
        ${typeof navigator.share === "function" ? btn("share", icon("share", 16) + " " + tr("Teilen|Share|Partager|Compartir"), "secondary") : ""}
      </div>
    </div>`;
  }

  function renderPlayerGrid(r: RoomSnapshot): string {
    const seats: string[] = [];
    const activeCount = r.players.filter((p) => p.role === "player").length;
    for (let i = 0; i < r.settings.maxPlayers; i++) {
      const p = r.players[i];
      if (!p) {
        seats.push(
          `<div class="seat empty"><span>${tr("Freier Platz|Open seat|Place libre|Lugar libre")}</span></div>`,
        );
        continue;
      }
      const isSelf = p.id === r.selfId;
      seats.push(`<div class="seat occupied ${isSelf ? "self" : ""} ${p.role === "spectator" ? "spectator" : ""}">
        ${p.host ? '<span class="seat-crown" title="Host" aria-hidden="true">👑</span>' : ""}
        ${r.host && !isSelf ? `<button type="button" class="seat-kick" data-room="kick:${esc(p.id)}" title="${tr("Entfernen|Kick|Exclure|Expulsar")}" aria-label="${tr("Entfernen|Kick|Exclure|Expulsar")} ${esc(p.name)}">×</button>` : ""}
        ${renderAvatarSvg(p.avatar, 52, p.name)}
        <strong class="who">${esc(p.name)}</strong>
        <div class="seat-tags">
          ${p.host ? `<span class="tag host">Host</span>` : ""}
          ${isSelf ? `<span class="tag you">${tr("Du|You|Toi|Tú")}</span>` : ""}
          ${p.role === "spectator" ? `<span class="tag spec">${tr("Zuschauer|Spectator|Spectateur|Espectador")}</span>` : ""}
        </div>
      </div>`);
    }
    const roleToggleLabel =
      r.role === "player"
        ? icon("eye", 15) +
          " " +
          tr("Als Zuschauer wechseln|Switch to spectator|Devenir spectateur|Ver como espectador")
        : icon("users", 15) +
          " " +
          tr("Als Spieler mitmachen|Join as player|Devenir joueur|Jugar");

    return `<div class="lobby-card players-card">
      <div class="card-head">
        <h3>${tr("Spieler|Players|Joueurs|Jugadores")} <span class="muted">${r.players.length} / ${r.settings.maxPlayers}</span></h3>
        ${btn("toggle-role", roleToggleLabel, "ghost-btn")}
      </div>
      <div class="seat-grid">${seats.join("")}</div>
      ${activeCount < 2 ? `<p class="muted small-note">${tr("Zum Starten braucht es mindestens 2 aktive Spieler.|At least 2 active players are needed to start.|Il faut au moins 2 joueurs actifs pour démarrer.|Se necesitan al menos 2 jugadores activos.")}</p>` : ""}
    </div>`;
  }

  function renderSettingsPanel(r: RoomSnapshot): string {
    const dis = r.host ? "" : "disabled";
    const s = r.settings;
    const presetButtons = PRESETS.map((pr) => {
      const activePreset =
        pr.playlist.length === s.playlist.length &&
        pr.playlist.every((id, idx) => s.playlist[idx] === id);
      return `<button type="button" ${dis} data-room="preset:${pr.id}" class="pill-btn ${activePreset ? "active" : ""}">${tr(pr.label)}</button>`;
    }).join("");

    const gamePills = DISCIPLINES.map((d) => {
      const orderIdx = s.playlist.indexOf(d.id);
      const picked = orderIdx >= 0;
      return `<button type="button" ${dis} data-room="toggle-game:${d.id}" class="game-chip ${picked ? "picked" : ""}" aria-pressed="${picked}">
        <span class="chip-icon">${icon(d.icon, 16)}</span>
        <span class="chip-label">${tr(d.names)}</span>
        ${picked ? `<b class="chip-order">${orderIdx + 1}</b>` : ""}
      </button>`;
    }).join("");

    const activePlayers = r.players.filter((p) => p.role === "player").length;
    const canStart = r.host && activePlayers >= 2;

    return `<div class="lobby-card settings-card">
      <h3>${tr("Einstellungen|Settings|Paramètres|Ajustes")}</h3>
      <div class="setting-group">
        <span class="setting-label">${tr("Vorlagen|Presets|Préréglages|Plantillas")}</span>
        <div class="preset-grid">${presetButtons}</div>
      </div>

      <div class="setting-group">
        <span class="setting-label">${tr("Spiele-Playlist|Game playlist|Playlist de jeux|Lista de juegos")} (${s.playlist.length}/6)</span>
        <div class="playlist-grid">${gamePills}</div>
      </div>

      <div class="setting-row">
        <label for="opt-diff">${tr("Schwierigkeit|Difficulty|Difficulté|Dificultad")}</label>
        <select id="opt-diff" ${dis}>
          <option value="progressive" ${s.difficulty === "progressive" ? "selected" : ""}>${tr("Steigend|Progressive|Progressif|Progresiva")}</option>
          <option value="easy" ${s.difficulty === "easy" ? "selected" : ""}>${tr("Leicht|Easy|Facile|Fácil")}</option>
          <option value="medium" ${s.difficulty === "medium" ? "selected" : ""}>${tr("Mittel|Medium|Moyen|Media")}</option>
          <option value="hard" ${s.difficulty === "hard" ? "selected" : ""}>${tr("Schwer|Hard|Difficile|Difícil")}</option>
        </select>
      </div>

      <div class="setting-row">
        <label for="opt-q">${tr("Aufgaben pro Spiel|Questions per game|Questions par jeu|Preguntas por juego")}</label>
        <select id="opt-q" ${dis}>
          ${[5, 8, 10].map((n) => `<option value="${n}" ${s.questionsPerGame === n ? "selected" : ""}>${n}</option>`).join("")}
        </select>
      </div>

      <div class="setting-row">
        <label for="opt-score">${tr("Wertung|Scoring|Score|Puntuación")}</label>
        <select id="opt-score" ${dis}>
          <option value="points" ${s.scoring === "points" ? "selected" : ""}>${tr("Punkte + Tempo|Points + speed|Points + vitesse|Puntos + rapidez")}</option>
          <option value="classic" ${s.scoring === "classic" ? "selected" : ""}>${tr("Klassisch (Treffer → Zeit)|Classic (Accuracy → Time)|Classique (Précision → Temps)|Clásico (Precisión → Tiempo)")}</option>
        </select>
      </div>

      <div class="setting-row">
        <label for="opt-max">${tr("Max. Spieler|Max players|Joueurs max.|Máx. jugadores")}</label>
        <select id="opt-max" ${dis}>
          ${[2, 3, 4, 5, 6, 7, 8].map((n) => `<option value="${n}" ${s.maxPlayers === n ? "selected" : ""}>${n}</option>`).join("")}
        </select>
      </div>

      <div class="setting-group access-group">
        <span class="setting-label">${tr("Raumzugang|Room access|Accès à la salle|Acceso a la sala")}</span>
        <label class="lock-toggle">
          <input type="checkbox" id="opt-lock" ${s.locked ? "checked" : ""} ${dis}>
          <span>${icon("lock", 15)} ${tr("Raum sperren|Lock room|Verrouiller la salle|Bloquear sala")}</span>
        </label>
        ${
          r.host
            ? `<div class="pwd-row">
                <input id="opt-pwd" type="password" maxlength="32" value="${esc(passwordDraft)}" placeholder="${s.hasPassword ? tr("Neues Passwort (leer = entfernen)|New password (empty = clear)|Nouveau mot de passe|Nueva contraseña") : tr("Optionales Passwort…|Optional password…|Mot de passe optionnel…|Contraseña opcional…")}">
                ${btn("set-pwd", tr("Setzen|Set|Définir|Fijar"), "secondary")}
              </div>`
            : `<p class="muted small-note">${s.hasPassword ? "🔒 " + tr("Passwortgeschützt|Password protected|Protégé par mot de passe|Protegido con contraseña") : tr("Kein Passwort|No password|Sans mot de passe|Sin contraseña")}</p>`
        }
      </div>

      <div class="lobby-start">
        ${
          r.host
            ? btn(
                "start",
                icon("play", 18) +
                  " " +
                  tr("Spiel starten|Start game|Lancer la partie|Iniciar partida"),
                "primary full-btn",
                canStart ? 'data-testid="start-room"' : "disabled",
              )
            : `<p class="waiting-pill">${tr("Warte auf den Host…|Waiting for host…|En attente de l’hôte…|Esperando al anfitrión…")}</p>`
        }
      </div>
    </div>`;
  }

  function renderStandings(r: RoomSnapshot): string {
    const activePlayers = r.players.filter((p) => p.role === "player");
    const spectators = r.players.filter((p) => p.role === "spectator");
    const rows = activePlayers
      .map((p, idx) => {
        const isSelf = p.id === r.selfId;
        const pct = p.total ? Math.round((p.correct / p.total) * 100) + "%" : "–";
        const scoreVal =
          r.settings.scoring === "points"
            ? `<strong>${p.points}</strong>`
            : `<strong>${pct}</strong>`;
        const progress = p.sessionDone
          ? "✓"
          : `${p.sessionTotal}/${r.settings.questionsPerGame}`;
        return `<div class="standing-row ${isSelf ? "self" : ""}">
          <span class="standing-rank">#${idx + 1}</span>
          ${renderAvatarSvg(p.avatar, 32, p.name)}
          <strong class="who">${esc(p.name)}</strong>
          <span class="standing-prog">${r.phase === "playing" ? progress : pct}</span>
          <span class="standing-pts">${scoreVal}</span>
        </div>`;
      })
      .join("");
    const specLine = spectators.length
      ? `<p class="muted small-note">👁 ${tr("Zuschauer|Spectators|Spectateurs|Espectadores")}: ${spectators.map((s) => esc(s.name)).join(", ")}</p>`
      : "";
    return `<div class="standings-panel">
      <h4>${tr("Live-Rangliste|Live standings|Classement en direct|Clasificación en vivo")}</h4>
      <div class="standings">${rows}</div>
      ${specLine}
    </div>`;
  }

  function renderTask(r: RoomSnapshot, q: Task): string {
    const g = r.game;
    const warmBtn = (label: string) => btn("warm", label, "primary");

    // 0: Pattern Recall
    if (g === 0) {
      const needed = q.countNeeded ?? q.marks?.length ?? 4;
      const cells = (q.cells ?? [])
        .map((v, i) => {
          const marked = q.marks?.includes(v) || selected.includes(v);
          return `<button type="button" ${q.warm ? "disabled" : ""} aria-label="${t(30)} ${i + 1}" class="${marked ? "right" : ""}" data-room="pick:${v}">${marked ? "●" : ""}</button>`;
        })
        .join("");
      return `<h3>${t(q.warm ? 17 : 21)}</h3>
        <div class="grid g0" style="--size:${q.size}">${cells}</div>
        ${q.warm ? warmBtn(t(20)) : btn("confirm", `${t(23)} · ${selected.length}/${needed}`, "primary", selected.length === needed ? "" : "disabled")}`;
    }

    // 1: Odd one out
    if (g === 1) {
      const cells = (q.cells ?? [])
        .map(
          (v, i) =>
            `<button type="button" aria-label="${t(30)} ${i + 1}" data-room="pick:${v}">${ARROWS[q.arrows![i]]}</button>`,
        )
        .join("");
      return `<h3>◎ ${ARROWS[q.target ?? 0]}</h3><div class="grid g1" style="--size:${q.size}">${cells}</div>`;
    }

    // 2, 3, 4: Mental Math, Sequences, Missing Number
    if (g >= 2 && g <= 4) {
      const cells = (q.cells ?? [])
        .map(
          (v) =>
            `<button type="button" data-room="pick:${v}">${v}</button>`,
        )
        .join("");
      return `<h3 class="problem-title">${esc(q.prompt ?? "")}</h3><div class="grid g2" style="--size:${q.size}">${cells}</div>`;
    }

    // 5: N-Back
    if (g === 5) {
      return `<p class="muted">${q.level}-back</p>
        <div class="stimulus" style="color:#ffffff">${"BKMRHTXS"[q.letter ?? 0]}</div>
        ${
          q.warm
            ? warmBtn(tr("Merken|Remember|Mémoriser|Memorizar"))
            : `<div class="tools">${btn("pick:0", tr("Anders|Different|Différent|Distinta"), "secondary")}${btn("pick:1", tr("Gleich|Same|Identique|Igual"), "primary")}</div>`
        }`;
    }

    // 6: Color focus (Stroop)
    if (g === 6) {
      const nColors = q.colorCount ?? 4;
      return `<div class="stimulus" style="color:${ink[q.color ?? 0]}">${tr(colors[q.word ?? 0])}</div>
        <div class="answers">${colors
          .slice(0, nColors)
          .map((c, i) => btn("pick:" + i, tr(c), "secondary"))
          .join("")}</div>`;
    }

    // 7: Schulte Grid
    if (g === 7) {
      const nums = q.numbers ?? [];
      const total = nums.length;
      const nextNum =
        q.dir === -1
          ? total - schulteProgress.length
          : schulteProgress.length + 1;
      const cells = nums
        .map((num, idx) => {
          const done = schulteProgress.includes(idx);
          const wrong = schulteWrong === idx;
          return `<button type="button" data-room="schulte:${idx}" class="${done ? "right" : wrong ? "wrong" : ""}" ${done ? "disabled" : ""}>${num}</button>`;
        })
        .join("");
      return `<h3>${esc(q.prompt ?? "")} · <span class="badge-next">${tr("Nächste|Next|Suivant|Siguiente")}: ${nextNum}</span></h3>
        <div class="grid g-schulte" style="--size:${q.size}">${cells}</div>`;
    }

    // 8: Spatial Trail (Corsi)
    if (g === 8) {
      const path = q.path ?? [];
      const needed = q.pathLength ?? path.length;
      const dirHint = q.reverse
        ? tr("↺ Rückwärts nachklicken!|↺ Replay backwards!|↺ En sens inverse !|↺ ¡En orden inverso!")
        : tr("→ In gleicher Reihenfolge tippen|→ Replay in same order|→ Rejoue dans l’ordre|→ Repite en el mismo orden");
      const cells = (q.cells ?? [])
        .map((v) => {
          const pIdx = q.warm ? path.indexOf(v) : selected.indexOf(v);
          const marked = pIdx >= 0;
          return `<button type="button" ${q.warm ? "disabled" : ""} class="${marked ? "right" : ""}" data-room="trail:${v}">${marked ? pIdx + 1 : ""}</button>`;
        })
        .join("");
      return `<h3>${q.warm ? tr("Merke dir den Pfad|Remember the path|Mémorise le trajet|Memoriza la ruta") : dirHint}</h3>
        <div class="grid g0" style="--size:${q.size}">${cells}</div>
        ${q.warm ? warmBtn(tr("Pfad starten|Start recall|Commencer|Empezar")) : btn("confirm", `${t(23)} · ${selected.length}/${needed}`, "primary", selected.length === needed ? "" : "disabled")}`;
    }

    // 9: Color Shade (Odd Color Out)
    if (g === 9) {
      const cells = (q.cells ?? [])
        .map((v) => {
          const isOdd = v === q.oddIndex;
          const bg = isOdd ? q.oddColor : q.baseColor;
          const assist = patternAssist ? (isOdd ? "◆" : "●") : "";
          return `<button type="button" class="shade-tile" style="background:${bg}" aria-label="${t(30)} ${v + 1}" data-room="pick:${v}">${assist}</button>`;
        })
        .join("");
      return `<h3>${tr("Finde die abweichende Farbnuance|Spot the different shade|Trouve la nuance différente|Halla el matiz distinto")}</h3>
        <div class="grid g-shade" style="--size:${q.size}">${cells}</div>
        <button type="button" class="ghost-btn small-btn" data-room="assist">${patternAssist ? "✓ " : ""}${tr("Muster-Hilfe|Pattern assist|Aide motif|Ayuda patrón")}</button>`;
    }

    // 10: Reflex Go/No-Go
    if (g === 10) {
      const isGo = Boolean(q.go);
      const cls = isGo ? "cue-go" : q.cueKind === 2 ? "cue-decoy" : "cue-stop";
      const text = isGo
        ? tr("JETZT!|GO!|GO !|¡YA!")
        : tr("STOPP!|STOP!|STOP !|¡ALTO!");
      return `<div class="reflex-stage">
        <div class="reflex-cue ${cls}">${isGo ? "⚡" : "✋"} <strong>${text}</strong></div>
        <div class="tools reflex-btns">
          ${btn("pick:1", "⚡ " + tr("JETZT tippen|Tap GO|Touche GO|Tocar YA"), "primary")}
          ${btn("pick:0", "✋ " + tr("STOPP / Halten|STOP / Hold|STOP / Retenir|ALTO / Frenar"), "secondary")}
        </div>
      </div>`;
    }

    // 11: Memory Pairs
    const targetSym = PAIR_SYMBOLS[q.targetSymbol ?? 0];
    const cells = (q.cells ?? [])
      .map((v) => {
        const showSym = q.warm || selected.includes(v);
        const symName = q.symbols ? PAIR_SYMBOLS[q.symbols[v]] : "";
        return `<button type="button" ${q.warm ? "disabled" : ""} class="pair-tile ${selected.includes(v) ? "right" : ""}" data-room="pair:${v}" aria-label="${t(30)} ${v + 1}">
          ${showSym && symName ? icon(symName, 26) : selected.includes(v) ? "●" : "?"}
        </button>`;
      })
      .join("");
    return `<h3>${
      q.warm
        ? tr("Merke dir alle Symbol-Paare|Memorize all symbol pairs|Mémorise les paires|Memoriza los pares")
        : `${tr("Finde das Paar|Find the pair|Trouve la paire|Halla el par")}: <span class="target-sym">${icon(targetSym, 24)}</span>`
    }</h3>
      <div class="grid g-pairs" style="--size:${q.cols ?? q.size}">${cells}</div>
      ${q.warm ? warmBtn(tr("Karten verdecken|Flip cards|Retourner|Ocultar")) : btn("confirm", `${t(23)} · ${selected.length}/2`, "primary", selected.length === 2 ? "" : "disabled")}`;
  }

  function renderArena(r: RoomSnapshot): string {
    const playlist = r.settings.playlist;
    const sessionHeader = `<div class="session-pill">
      <span>${tr("Spiel|Game|Jeu|Juego")} ${r.sessionIndex + 1}/${playlist.length} · <strong>${esc(gameName(r.game))}</strong></span>
      <span class="live-dot ${streamConnected ? "on" : ""}" title="${streamConnected ? "Live SSE" : "Sync"}">●</span>
    </div>`;

    if (r.phase === "countdown") {
      const secs = Math.max(1, Math.ceil(-r.elapsed / 1000));
      return `${sessionHeader}<div class="countdown-box"><p class="muted">${tr("Gleich geht’s los…|Starting in…|Départ dans…|Empezamos en…")}</p><div class="countdown-num">${secs}</div></div>`;
    }

    if (r.phase === "intermission") {
      const nextGame = playlist[r.sessionIndex + 1];
      const left = Math.max(1, Math.ceil(r.intermissionLeft / 1000));
      return `${sessionHeader}
        <div class="intermission-box">
          <h3>🏁 ${tr("Runde abgeschlossen!|Session complete!|Manche terminée !|¡Ronda terminada!")}</h3>
          <p>${tr("Nächstes Spiel|Next game|Jeu suivant|Siguiente juego")}: <strong>${esc(gameName(nextGame))}</strong> (${left}s)</p>
          ${r.host ? btn("next-session", tr("Sofort weiter →|Next game now →|Continuer →|Siguiente →"), "primary") : ""}
        </div>`;
    }

    if (r.phase === "results") {
      const gameNames = playlist.map((id) => gameName(id));
      return `${renderPodium(
        r.players,
        cleanNickname(profile.name),
        language(),
        gameNames,
        r.settings.scoring,
      )}
      <div class="results-actions">
        ${
          r.host
            ? btn(
                "again",
                icon("play", 16) +
                  " " +
                  tr("Zur Lobby / Revanche|Back to lobby / Rematch|Retour au salon / Revanche|Volver al lobby / Revancha"),
                "primary",
                'data-testid="room-rematch"',
              )
            : `<p class="muted">${tr("Warte auf den Host für eine neue Runde…|Waiting for host to start another round…|En attente de l’hôte…|Esperando al anfitrión…")}</p>`
        }
      </div>`;
    }

    // Playing phase
    if (!r.task) {
      const me = r.players.find((p) => p.id === r.selfId);
      if (r.role === "spectator") {
        return `${sessionHeader}<div class="spectator-banner">👁 ${tr("Du schaust live zu.|You are watching live.|Tu regardes en direct.|Estás mirando en vivo.")}</div>`;
      }
      return `${sessionHeader}<div class="waiting-box">
        <h3>✓ ${tr("Spiel beendet!|Finished!|Terminé !|¡Terminado!")}</h3>
        <p>${me ? `${me.sessionCorrect}/${me.sessionTotal} · ${me.sessionPoints} ${tr("Pkt.|pts|pts|pts")}` : ""}</p>
        <p class="muted">${tr("Warte auf die anderen Spieler…|Waiting for other players…|En attente des autres…|Esperando al resto…")}</p>
      </div>`;
    }

    return `${sessionHeader}
      <div class="task-meta">
        <span>${tr("Aufgabe|Task|Défi|Reto")} ${r.task.turn || "·"} / ${r.task.totalTurns}</span>
        <time id="elapsed">${formatTime(r.elapsed)}</time>
      </div>
      <div class="room-task-surface">${renderTask(r, r.task)}</div>`;
  }

  function updateBoardOnly() {
    if (!room) return;
    const ranks = root.querySelector("#ranks");
    if (ranks && room.phase !== "lobby" && room.phase !== "results") {
      ranks.innerHTML = renderStandings(room);
    }
    const clock = root.querySelector("#elapsed");
    if (clock) clock.textContent = formatTime(room.elapsed);
  }

  function draw() {
    clearReflexTimer();
    show(topicForRoom());
    if (!room) {
      root.innerHTML = `<section class="panel studio room room-entry">
        <div class="room-top-bar">${btn("exit", "← " + t(22), "link")}</div>
        <h2>${tr("Trainingsraum|Training room|Salle d’entraînement|Sala de entrenamiento")}</h2>
        <p class="muted">${tr("Erstelle deinen Avatar und spiele bis zu 6 Disziplinen live gegeneinander.|Create your avatar and play up to 6 disciplines live together.|Crée ton avatar et joue jusqu’à 6 disciplines en direct.|Crea tu avatar y juega hasta 6 disciplinas en directo.")}</p>
        ${renderMaintenancePanel()}
        ${renderEntry()}
        <p role="status" class="room-status">${draining ? tr(DRAINING_NOTICE) : ""}</p>
      </section>`;
      bindEntryInputs();
      return;
    }

    if (room.phase === "lobby") {
      root.innerHTML = `<section class="room-lobby-shell">
        <div class="room-top-bar">
          ${btn("exit", "← " + tr("Verlassen|Leave|Quitter|Salir"), "link")}
          <span class="live-badge ${streamConnected ? "on" : ""}">● ${streamConnected ? "Live" : "Sync"}</span>
        </div>
        <div class="lobby-grid">
          <div class="lobby-col-main">
            ${renderInviteCard(room)}
            ${renderPlayerGrid(room)}
          </div>
          <div class="lobby-col-side">
            ${renderSettingsPanel(room)}
          </div>
        </div>
        <p role="status" class="room-status"></p>
      </section>`;
      bindLobbyInputs();
      return;
    }

    root.innerHTML = `<section class="panel studio room room-arena">
      <div class="room-top-bar">
        ${btn("exit", "← " + tr("Verlassen|Leave|Quitter|Salir"), "link")}
        <span class="room-code-pill">${esc(room.code)}</span>
      </div>
      ${renderArena(room)}
      <p role="status" class="room-status"></p>
      <div id="ranks">${room.phase === "results" ? "" : renderStandings(room)}</div>
    </section>`;
  }

  function bindEntryInputs() {
    const nick = root.querySelector<HTMLInputElement>("#nickname");
    if (nick) {
      nick.oninput = () => {
        profile.name = nick.value;
        saveProfile(profile);
      };
    }
    const codeInput = root.querySelector<HTMLInputElement>("#join-code-input");
    if (codeInput) {
      codeInput.oninput = () => {
        joinCode = codeInput.value.toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 6);
        codeInput.value = joinCode;
      };
    }
    const pwdInput = root.querySelector<HTMLInputElement>("#join-password");
    if (pwdInput) {
      pwdInput.oninput = () => {
        joinPassword = pwdInput.value;
      };
    }
  }

  function bindLobbyInputs() {
    const invite = root.querySelector<HTMLInputElement>("#invite");
    if (invite) invite.onclick = () => invite.select();

    const pushSettings = (patch: Partial<RoomSettings>) => {
      if (!room?.host) return;
      void request("settings", { settings: { ...room.settings, ...patch } });
    };

    const diff = root.querySelector<HTMLSelectElement>("#opt-diff");
    if (diff) diff.onchange = () => pushSettings({ difficulty: diff.value as RoomSettings["difficulty"] });

    const qSel = root.querySelector<HTMLSelectElement>("#opt-q");
    if (qSel) qSel.onchange = () => pushSettings({ questionsPerGame: Number(qSel.value) as 5 | 8 | 10 });

    const scoreSel = root.querySelector<HTMLSelectElement>("#opt-score");
    if (scoreSel) scoreSel.onchange = () => pushSettings({ scoring: scoreSel.value as "points" | "classic" });

    const maxSel = root.querySelector<HTMLSelectElement>("#opt-max");
    if (maxSel) maxSel.onchange = () => pushSettings({ maxPlayers: Number(maxSel.value) });

    const lockCb = root.querySelector<HTMLInputElement>("#opt-lock");
    if (lockCb) lockCb.onchange = () => pushSettings({ locked: lockCb.checked });

    const pwd = root.querySelector<HTMLInputElement>("#opt-pwd");
    if (pwd) pwd.oninput = () => (passwordDraft = pwd.value);
  }

  function notify(msg: string) {
    const status = root.querySelector<HTMLElement>(".room-status");
    if (status) status.textContent = msg ? tr(msg) : "";
  }

  function applySnapshot(result: RoomSnapshot & { error?: string }, fromStream: boolean) {
    if (result.error === "gone") {
      stopStream();
      clearSession();
      room = undefined;
      draw();
      notify("Raum abgelaufen oder geschlossen|Room expired or closed|Salle expirée ou fermée|Sala caducada o cerrada");
      return;
    }
    if (!result.players) return;

    const prev = room;
    room = result;
    saveSession(result.code, result.token);
    if (!streamConnected && active) startStream(result.code, result.token);

    if (
      !prev ||
      prev.step !== result.step ||
      prev.run !== result.run ||
      prev.sessionIndex !== result.sessionIndex ||
      prev.phase !== result.phase
    ) {
      selected = [];
      schulteProgress = [];
      schulteWrong = -1;
      inflightAnswerKey = "";
      busy = false;
    }

    const canPatchOnly =
      fromStream &&
      prev &&
      prev.phase === "playing" &&
      result.phase === "playing" &&
      prev.step === result.step &&
      prev.run === result.run &&
      prev.sessionIndex === result.sessionIndex &&
      prev.host === result.host &&
      Boolean(prev.task) === Boolean(result.task);

    if (canPatchOnly) updateBoardOnly();
    else draw();
  }

  async function request(action: string, data: object = {}) {
    const isPoll = action === "poll";
    const isAnswer = action === "answer";
    const isSettings = action === "settings";
    const answerKey =
      isAnswer && room ? `${room.run}:${room.sessionIndex}:${room.step}` : "";
    if (isPoll && (polling || busy)) return;
    if (isAnswer) {
      if (answerKey && inflightAnswerKey === answerKey) return;
      inflightAnswerKey = answerKey;
    } else if (!isPoll && !isSettings && busy) {
      return;
    }
    if (isSettings && room && "settings" in data) {
      room.settings = {
        ...room.settings,
        ...(data as { settings: Partial<RoomSettings> }).settings,
      };
    }
    if (isPoll) polling = true;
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
        stopStream();
        clearSession();
        room = undefined;
        draw();
        notify("Raum nicht gefunden oder abgelaufen|Room not found or expired|Salle introuvable ou expirée|Sala no encontrada o caducada");
        return;
      }
      if (result.error === "name") {
        notify("Gültigen, noch freien Namen wählen (1–20 Zeichen)|Choose a valid unused name (1–20 characters)|Choisis un pseudo libre (1–20 caractères)|Elige un apodo válido y libre (1–20 caracteres)");
        return;
      }
      if (result.error === "password") {
        needsPassword = true;
        draw();
        notify("Passwort erforderlich oder falsch|Password required or incorrect|Mot de passe requis ou incorrect|Contraseña requerida o incorrecta");
        return;
      }
      if (result.error === "locked") {
        notify("Dieser Raum ist gesperrt|This room is locked|Cette salle est verrouillée|Esta sala está bloqueada");
        return;
      }
      if (result.error === "full") {
        notify("Raum ist voll oder bereits gestartet|Room is full or already started|Salle complète ou déjà lancée|Sala llena o ya iniciada");
        return;
      }
      if (result.error === "rate_limited") {
        notify("Zu viele Anfragen – bitte kurz warten|Too many requests – please wait|Trop de requêtes – patiente|Demasiadas peticiones – espera");
        return;
      }
      if (result.error === "draining") {
        enterMaintenance(result.retryAfterSec);
        draw();
        notify(DRAINING_NOTICE);
        root
          .querySelector<HTMLButtonElement>('[data-testid="maintenance-solo"]')
          ?.focus({ preventScroll: true });
        return;
      }
      if (result.error === "unavailable") {
        notify("Dienst kurzzeitig nicht erreichbar – bitte erneut versuchen|Service temporarily unavailable – please try again|Service temporairement indisponible – réessaie|Servicio temporalmente no disponible – inténtalo de nuevo");
        return;
      }
      if (result.error) return;

      clearMaintenance();
      notify("");
      if (action === "password") {
        passwordDraft = "";
        showToast(tr("Passwort aktualisiert|Password updated|Mot de passe mis à jour|Contraseña actualizada"), "ok");
      }
      applySnapshot(result, isPoll);
    } catch {
      if (active && ticket === epoch) {
        notify("Verbindung prüfen|Check connection|Vérifie la connexion|Comprueba la conexión");
      }
    } finally {
      if (isAnswer && inflightAnswerKey === answerKey) inflightAnswerKey = "";
      if (ticket === epoch) {
        busy = false;
        polling = false;
        if (active && draining) syncMaintenanceControls();
      }
    }
  }

  async function tryResumeOrPeek() {
    const ticket = epoch;
    const saved = loadSession();
    const inv = invitation();
    if (saved && (!inv || saved.code === inv)) {
      const res = await api("resume", { code: saved.code, token: saved.token }).catch(() => null);
      if (!active || ticket !== epoch) return;
      if (res && res.players) {
        applySnapshot(res, false);
        showToast(tr("Wieder verbunden!|Reconnected!|Reconnecté !|¡Reconectado!"), "ok");
        return;
      }
      if (res?.error === "gone") {
        stopStream();
        clearSession();
        room = undefined;
        draw();
        notify("Raum nicht gefunden oder abgelaufen|Room not found or expired|Salle introuvable ou expirée|Sala no encontrada o caducada");
        return;
      }
      clearSession();
    }
    if (inv) {
      joinCode = inv;
      const info = await api("peek", { code: inv }).catch(() => null);
      if (!active || ticket !== epoch) return;
      if (info?.hasPassword) {
        needsPassword = true;
        draw();
      }
    }
  }

  function act(key: string) {
    if (key === "open") {
      clearMaintenance();
      active = true;
      startPollTimer();
      profile = loadProfile();
      joinCode = invitation() ?? joinCode;
      draw();
      window.scrollTo(0, 0);
      void tryResumeOrPeek();
      return;
    }

    if (key === "solo") {
      close();
      onSolo?.();
      return;
    }

    if (key === "retry-create") {
      if (busy || (draining && Date.now() < retryUntil)) return;
      if (!isValidNickname(profile.name)) {
        notify("Bitte einen gültigen Spitznamen eingeben (1–20 Zeichen)|Please enter a valid nickname (1–20 characters)|Entre un pseudo valide (1–20 caractères)|Introduce un apodo válido (1–20 caracteres)");
        return;
      }
      saveProfile(profile);
      void request("create", {
        name: cleanNickname(profile.name),
        avatar: profile.avatar,
      });
      return;
    }

    if (key === "av-random") {
      profile.avatar = differentRandomAvatar(profile.avatar);
      saveProfile(profile);
      draw();
      return;
    }
    if (key.startsWith("av-prev-") || key.startsWith("av-next-")) {
      const delta = key.startsWith("av-prev-") ? -1 : 1;
      const part = key.slice(8) as AvatarPart;
      profile.avatar = stepAvatarPart(profile.avatar, part, delta);
      saveProfile(profile);
      draw();
      return;
    }

    if (key === "assist") {
      patternAssist = !patternAssist;
      draw();
      return;
    }

    if (key === "create") {
      if (busy || (draining && Date.now() < retryUntil)) return;
      if (!isValidNickname(profile.name)) {
        notify("Bitte einen gültigen Spitznamen eingeben (1–20 Zeichen)|Please enter a valid nickname (1–20 characters)|Entre un pseudo valide (1–20 caractères)|Introduce un apodo válido (1–20 caracteres)");
        return;
      }
      saveProfile(profile);
      void request("create", {
        name: cleanNickname(profile.name),
        avatar: profile.avatar,
      });
      return;
    }

    if (key === "join-code") {
      const code = (joinCode || invitation() || "").trim().toUpperCase();
      if (code.length < 4) {
        notify("Bitte gültigen Raumcode eingeben|Please enter a valid room code|Entre un code valide|Introduce un código válido");
        return;
      }
      if (!isValidNickname(profile.name)) {
        notify("Bitte einen gültigen Spitznamen eingeben (1–20 Zeichen)|Please enter a valid nickname (1–20 characters)|Entre un pseudo valide (1–20 caractères)|Introduce un apodo válido (1–20 caracteres)");
        return;
      }
      saveProfile(profile);
      void request("join", {
        code,
        name: cleanNickname(profile.name),
        avatar: profile.avatar,
        password: joinPassword,
      });
      return;
    }

    if (!room) return;

    if (key === "copy") {
      void navigator.clipboard
        ?.writeText(link())
        .then(() =>
          showToast(
            tr("Einladungslink kopiert!|Invite link copied!|Lien copié !|¡Enlace copiado!"),
            "ok",
          ),
        )
        .catch(() => {
          root.querySelector<HTMLInputElement>("#invite")?.select();
        });
      return;
    }

    if (key === "share" && typeof navigator.share === "function") {
      void navigator
        .share({ title: "Brain Fitness", text: room.code, url: link() })
        .catch(() => {});
      return;
    }

    if (key === "toggle-role") {
      void request("role", {
        role: room.role === "player" ? "spectator" : "player",
      });
      return;
    }

    if (key.startsWith("kick:")) {
      void request("kick", { targetId: key.slice(5) });
      return;
    }

    if (key.startsWith("preset:") && room.host) {
      const preset = PRESETS.find((p) => p.id === key.slice(7));
      if (preset) {
        void request("settings", {
          settings: { ...room.settings, playlist: [...preset.playlist] },
        });
      }
      return;
    }

    if (key.startsWith("toggle-game:") && room.host) {
      const gid = Number(key.slice(12));
      const list = [...room.settings.playlist];
      const idx = list.indexOf(gid);
      if (idx >= 0) {
        if (list.length <= 1) return; // keep at least 1 game
        list.splice(idx, 1);
      } else {
        if (list.length >= 6) {
          showToast(tr("Maximal 6 Spiele pro Session|Maximum 6 games per session|Maximum 6 jeux par session|Máximo 6 juegos por sesión"), "info");
          return;
        }
        list.push(gid);
      }
      void request("settings", { settings: { ...room.settings, playlist: list } });
      return;
    }

    if (key === "set-pwd" && room.host) {
      void request("password", { password: passwordDraft });
      return;
    }

    if (key === "start") {
      void request("start");
      return;
    }

    if (key === "next-session") {
      void request("next_session");
      return;
    }

    if (key === "again") {
      void request("again");
      return;
    }

    if (key === "warm") {
      void request("answer", { choice: [] });
      return;
    }

    if (key.startsWith("pick:")) {
      const v = Number(key.slice(5));
      if (room.game === 0) {
        const needed = room.task?.countNeeded ?? 4;
        if (!selected.includes(v) && selected.length >= needed) return;
        selected = selected.includes(v)
          ? selected.filter((x) => x !== v)
          : [...selected, v];
        draw();
        return;
      }
      void request("answer", { choice: [v] });
      return;
    }

    if (key.startsWith("trail:")) {
      const v = Number(key.slice(6));
      const needed = room.task?.pathLength ?? 4;
      const idx = selected.indexOf(v);
      if (idx >= 0) {
        selected = selected.slice(0, idx);
      } else if (selected.length < needed) {
        selected = [...selected, v];
      }
      draw();
      return;
    }

    if (key.startsWith("pair:")) {
      const v = Number(key.slice(5));
      if (selected.includes(v)) {
        selected = selected.filter((x) => x !== v);
      } else if (selected.length < 2) {
        selected = [...selected, v];
      }
      draw();
      return;
    }

    if (key.startsWith("schulte:") && room.task?.numbers) {
      const idx = Number(key.slice(8));
      const nums = room.task.numbers;
      const expectedNum =
        room.task.dir === -1
          ? nums.length - schulteProgress.length
          : schulteProgress.length + 1;
      if (nums[idx] === expectedNum) {
        schulteWrong = -1;
        schulteProgress = [...schulteProgress, idx];
        if (schulteProgress.length === nums.length) {
          void request("answer", { choice: schulteProgress });
        } else {
          draw();
        }
      } else {
        schulteWrong = idx;
        draw();
      }
      return;
    }

    if (key === "confirm") {
      void request("answer", { choice: selected });
      return;
    }
  }

  return { card, draw, act, close, invited: available && !!invitation() };
}
