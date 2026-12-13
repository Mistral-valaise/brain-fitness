/**
 * Open-source attribution footer inspired by Kritzel.
 * Links to the GitHub repository and the author's homepage without referrer.
 */
export const APP_VERSION = "0.6.0";
export const REPOSITORY_URL = "https://github.com/Mistral-valaise/brain-fitness";
export const AUTHOR = {
  name: "Mistral N",
  url: "https://mistraln.de/",
} as const;

const COPY = {
  openSource: "Open Source|Open Source|Open Source|Código abierto",
  sourceCode:
    "Quellcode auf GitHub|Source on GitHub|Code source sur GitHub|Código en GitHub",
  version: "Version|Version|Version|Versión",
  createdBy: "Erstellt von|Created by|Créé par|Creado por",
  roomNote:
    "Im Raum sehen alle deinen Spitznamen, Avatar und Punktestand. Räume laufen nach einer Stunde ab.|Everyone in the room sees your nickname, avatar and score. Rooms expire after one hour.|Les joueurs voient ton pseudo, avatar et score. La salle expire après une heure.|Todos en la sala ven tu apodo, avatar y puntuación. La sala caduca en una hora.",
};

export function renderFooter(
  lang: number,
  note: string,
  mode: "solo" | "room" = "solo",
): string {
  const tr = (s: string) => s.split("|")[lang] ?? s.split("|")[0];
  const privacy = mode === "room" ? tr(COPY.roomNote) : note;
  return `<div class="footer-meta">
    <p class="footer-note">${privacy}</p>
    <p class="footer-links">
      <span>${tr(COPY.openSource)}</span>
      <span aria-hidden="true">·</span>
      <a href="${REPOSITORY_URL}" target="_blank" rel="noopener noreferrer" data-testid="repository-link">${tr(COPY.sourceCode)}</a>
      <span aria-hidden="true">·</span>
      <span data-testid="app-version">${tr(COPY.version)} ${APP_VERSION}</span>
    </p>
    <p class="footer-credit" data-testid="created-by">
      ${tr(COPY.createdBy)} <a href="${AUTHOR.url}" target="_blank" rel="noopener noreferrer" data-testid="author-link">${AUTHOR.name}</a>
    </p>
  </div>`;
}
