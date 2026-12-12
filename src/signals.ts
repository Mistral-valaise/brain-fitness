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
  const id = (size: number) =>
    Array.from(crypto.getRandomValues(new Uint8Array(size)), (n) =>
      n.toString(16).padStart(2, "0"),
    ).join("");
  const traceparent = "00-" + id(16) + "-" + id(8) + "-01";
  const start = performance.now();
  void fetch("/signal", {
    method: "POST",
    body:
      event === "ready"
        ? "ready:" + Math.min(60000, Math.round(performance.now()))
        : event,
    headers: { traceparent, "Content-Type": "application/x-bf-event" },
    credentials: "omit",
    referrerPolicy: "no-referrer",
    keepalive: true,
  })
    .then((response) => {
      if (!response.ok) return;
      return fetch("/client-span", {
        method: "POST",
        credentials: "omit",
        referrerPolicy: "no-referrer",
        keepalive: true,
        headers: { traceparent, "Content-Type": "application/x-bf-event" },
        body: String(
          Math.min(60000, Math.max(1, Math.round(performance.now() - start))),
        ),
      });
    })
    .catch(() => {});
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
