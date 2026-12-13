import {
  DISCIPLINES,
  DOMAIN_LABELS,
  type DomainId,
} from "./games-extra.js";

export type History = { days: number[]; best: number; longest: number };

export const localDay = (date = new Date()) =>
  Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()) / 86400000;

export function streak(days: number[], today = localDay()) {
  let end = days.includes(today) ? today : today - 1;
  let count = 0;
  while (days.includes(end--)) count++;
  return count;
}

export function complete(
  h: History,
  score: number,
  day = localDay(),
): History {
  const days = [...new Set([...h.days, day])].sort((a, b) => a - b);
  return {
    days,
    best: Math.max(h.best, score),
    longest: Math.max(h.longest, streak(days, day)),
  };
}

export function summary(h: History, lang: number) {
  const tr = (s: string) => s.split("|")[lang] ?? s.split("|")[0];
  const today = localDay();
  const labels = [
    "Serie|Streak|Série|Racha",
    "Längste Serie|Best streak|Série record|Mejor racha",
    "Bestleistung|Best round|Meilleur score|Mejor ronda",
  ];
  const numbers = [streak(h.days), h.longest, h.best + "/15"];
  const fmt = new Intl.DateTimeFormat(["de", "en", "fr", "es"][lang], {
    weekday: "short",
    timeZone: "UTC",
  });
  const week = Array.from({ length: 7 }, (_, i) => {
    const d = today - 6 + i;
    const done = h.days.includes(d);
    return `<span><b class="${done ? "done" : ""}">${done ? "✓" : "·"}</b>${fmt.format(d * 86400000)}</span>`;
  });
  return `<section class="week"><h3>${tr("Tagesrunden · letzte 7 Tage|Daily workouts · last 7 days|Séances · 7 derniers jours|Sesiones · últimos 7 días")}</h3><div>${week.join("")}</div>
 <div class="stats">${numbers.map((n, i) => `<div><strong>${n}</strong>${tr(labels[i])}</div>`).join("")}</div></section>`;
}

/**
 * Renders a 4-domain local cognitive game profile (Memory, Focus, Logic, Perception)
 * computed purely from local game levels & star ratings (no clinical claims).
 */
export function skillProfile(
  levels: number[],
  stars: Record<number, number>,
  lang: number,
): string {
  const tr = (s: string) => s.split("|")[lang] ?? s.split("|")[0];
  const domains: DomainId[] = ["memory", "focus", "logic", "perception"];
  const bars = domains
    .map((dom) => {
      const items = DISCIPLINES.filter(
        (d) => d.domain === dom && d.id !== 5 && d.id !== 6,
      );
      const scores = items.map((d) => {
        const idx = d.id >= 7 ? d.id - 2 : d.id;
        const lv = levels[idx] ?? 1;
        const st = stars[d.id] ?? 0;
        return Math.min(100, Math.round((lv / 10) * 65 + (st / 5) * 35));
      });
      const avg = scores.length
        ? Math.round(scores.reduce((a, b) => a + b, 0) / scores.length)
        : 10;
      return `<div class="skill-row">
        <div class="skill-head"><span>${tr(DOMAIN_LABELS[dom])}</span><strong>${avg}%</strong></div>
        <div class="skill-track"><span class="skill-fill dom-${dom}" style="width:${Math.max(8, avg)}%"></span></div>
      </div>`;
    })
    .join("");
  return `<section class="skill-card">
    <h3>${tr("Dein Trainingsprofil|Your training profile|Ton profil d’entraînement|Tu perfil de entrenamiento")}</h3>
    <div class="skill-grid">${bars}</div>
    <p class="skill-hint">${tr("Basiert auf deinen lokalen Spielstufen und Sternen (reine Spielwerte).|Based on your local game levels and stars (game metrics only).|Basé sur tes niveaux locaux et étoiles (scores de jeu uniquement).|Basado en tus niveles y estrellas locales (solo valores de juego).")}</p>
  </section>`;
}
