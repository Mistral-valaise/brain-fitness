const mode = document
  .querySelector('meta[name="bf-signals"]')
  ?.getAttribute("content");
let consent = false;
try {
  consent = mode === "opt-in" && localStorage.getItem("bf-share") === "yes";
} catch {}
export function emit(
  event: "ready" | "error" | "exercise" | "daily" | "sudoku" | "orbit",
) {
  if (!mode || (!consent && event !== "ready" && event !== "error")) return;
  void fetch("/signal", {
    method: "POST",
    body:
      event === "ready"
        ? "ready:" + Math.min(60000, Math.round(performance.now()))
        : event,
    headers: { "Content-Type": "application/x-bf-event" },
    credentials: "omit",
    referrerPolicy: "no-referrer",
    keepalive: true,
  }).catch(() => {});
}
export function preferences(lang: number) {
  if (mode !== "opt-in") return "";
  const label =
    "Anonyme Spielabschlüsse teilen (ohne Punkte)|Share anonymous game completions (no scores)|Partager les fins de jeu anonymes (sans score)|Compartir partidas terminadas anónimas (sin puntos)".split(
      "|",
    )[lang];
  return `<label class="consent"><input type="checkbox" id="share" ${consent ? "checked" : ""}> ${label}</label>`;
}
document.addEventListener("change", (e) => {
  if (e.target instanceof HTMLInputElement && e.target.id === "share") {
    consent = e.target.checked;
    try {
      localStorage.setItem("bf-share", consent ? "yes" : "no");
    } catch {}
  }
});
if (mode) {
  window.addEventListener("error", () => emit("error"));
  window.addEventListener("unhandledrejection", () => emit("error"));
}
