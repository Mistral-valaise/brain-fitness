import { type AvatarParts, renderAvatarSvg } from "./avatar.js";
import { esc, formatTime } from "./dom.js";

export interface PodiumEntry {
  id: string;
  name: string;
  avatar: AvatarParts | number;
  points: number;
  correct: number;
  total: number;
  ms: number | null;
  sessionScores?: number[];
  role?: "player" | "spectator";
}

/**
 * Renders a Kritzel-style Top-3 animated podium (winner centered in slot 1,
 * runner-up left, third right) plus optional reduced-motion-safe confetti
 * and per-game breakdown table for multi-game sessions.
 */
export function renderPodium(
  entries: PodiumEntry[],
  selfName: string,
  lang: number,
  gameNames: string[],
  scoring: "points" | "classic" = "points",
): string {
  const tr = (s: string) => s.split("|")[lang] ?? s.split("|")[0];
  const players = entries.filter((e) => e.role !== "spectator");
  if (!players.length) return "";
  const top = players.slice(0, 3);
  const spots = [
    { order: 2, cls: "place-1", delay: "220ms", rank: 1 },
    { order: 1, cls: "place-2", delay: "100ms", rank: 2 },
    { order: 3, cls: "place-3", delay: "0ms", rank: 3 },
  ];

  const winner = top[0];
  const confetti = Array.from({ length: 18 }, (_, i) => {
    const left = (i * 19 + 7) % 94;
    const delay = ((i * 130) % 900) + "ms";
    const color = ["#604ae7", "#38d9a9", "#ffd43b", "#ff6b6b", "#4dabf7", "#da77f2"][
      i % 6
    ];
    return `<i class="confetti-bit" style="left:${left}%;animation-delay:${delay};background:${color}"></i>`;
  }).join("");

  const podiumItems = top
    .map((entry, idx) => {
      const spot = spots[idx];
      const isSelf = entry.name === selfName;
      const pct = entry.total
        ? Math.round((entry.correct / entry.total) * 100) + "%"
        : "–";
      const metric =
        scoring === "points"
          ? `${entry.points} ${tr("Pkt.|pts|pts|pts")}`
          : `${pct} · ${entry.ms !== null ? formatTime(entry.ms) : "–"}`;
      return `<li class="podium-place ${spot.cls}" data-testid="podium-place" data-rank="${spot.rank}" style="order:${spot.order};animation-delay:${spot.delay}">
        ${spot.rank === 1 ? '<span class="podium-crown" aria-hidden="true">👑</span>' : ""}
        ${renderAvatarSvg(entry.avatar, spot.rank === 1 ? 82 : 64, entry.name)}
        <strong class="podium-name">${esc(entry.name)}${isSelf ? ` <em class="tag-you">${tr("Du|You|Toi|Tú")}</em>` : ""}</strong>
        <span class="podium-score">${metric}</span>
        <span class="podium-meta">${entry.correct}/${entry.total} (${pct})</span>
        <div class="podium-step step-${spot.rank}" aria-label="${tr("Platz|Place|Place|Puesto")} ${spot.rank}"><span>${spot.rank}</span></div>
      </li>`;
    })
    .join("");

  const breakdown =
    gameNames.length > 1
      ? `<div class="session-breakdown">
          <h4>${tr("Ergebnisse pro Spiel|Scores by game|Scores par jeu|Resultados por juego")}</h4>
          <div class="breakdown-scroll">
            <table class="breakdown-table">
              <thead><tr><th>${tr("Spieler|Player|Joueur|Jugador")}</th>${gameNames.map((g) => `<th>${esc(g)}</th>`).join("")}<th>${tr("Gesamt|Total|Total|Total")}</th></tr></thead>
              <tbody>
                ${players
                  .map(
                    (p, idx) => `<tr class="${p.name === selfName ? "self" : ""}">
                    <td><span class="rank-num">#${idx + 1}</span> ${esc(p.name)}</td>
                    ${gameNames.map((_, gi) => `<td>${p.sessionScores?.[gi] ?? 0}</td>`).join("")}
                    <td><strong>${scoring === "points" ? p.points : `${p.correct}/${p.total}`}</strong></td>
                  </tr>`,
                  )
                  .join("")}
              </tbody>
            </table>
          </div>
        </div>`
      : "";

  return `<div class="podium-wrap">
    <div class="confetti" aria-hidden="true">${confetti}</div>
    <p class="winner-banner" data-testid="winner-banner">🏆 ${esc(winner.name)} ${tr("gewinnt!|wins!|gagne !|¡gana!")}</p>
    <ol class="podium" data-testid="podium" aria-label="${tr("Siegerpodium|Podium|Podium|Podio")}">${podiumItems}</ol>
    ${breakdown}
  </div>`;
}
