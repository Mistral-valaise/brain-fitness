export type History = { days: number[]; best: number; longest: number };
export const localDay = (date = new Date()) =>
  Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()) / 86400000;
export function streak(days: number[], today = localDay()) {
  let end = days.includes(today) ? today : today - 1;
  let count = 0;
  while (days.includes(end--)) count++;
  return count;
}
export function complete(h: History, score: number, day = localDay()): History {
  const days = [...new Set([...h.days, day])].sort((a, b) => a - b);
  return {
    days,
    best: Math.max(h.best, score),
    longest: Math.max(h.longest, streak(days, day)),
  };
}
export function summary(h: History, lang: number) {
  const tr = (s: string) => s.split("|")[lang];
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
