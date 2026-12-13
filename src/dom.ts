/**
 * Safe DOM, text escaping and toast helpers.
 * User-controlled strings must always go through `esc()` or `textContent`.
 */
export function esc(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

let toastTimer: ReturnType<typeof setTimeout> | undefined;

export function showToast(message: string, kind: "info" | "ok" | "error" = "info") {
  let el = document.querySelector<HTMLElement>("#bf-toast");
  if (!el) {
    el = document.createElement("div");
    el.id = "bf-toast";
    el.setAttribute("role", "status");
    el.setAttribute("aria-live", "polite");
    document.body.appendChild(el);
  }
  el.textContent = message;
  el.className = "bf-toast show " + kind;
  if (toastTimer) clearTimeout(toastTimer);
  toastTimer = setTimeout(() => {
    el?.classList.remove("show");
  }, 2600);
}

/**
 * Formats milliseconds as `M:SS` (or `M:SS.d` when sub-second precision helps).
 */
export function formatTime(ms: number, tenths = false): string {
  const clamped = Math.max(0, ms);
  const mins = Math.floor(clamped / 60000);
  const secs = Math.floor(clamped / 1000) % 60;
  const base = mins + ":" + String(secs).padStart(2, "0");
  if (!tenths) return base;
  return base + "." + Math.floor((clamped % 1000) / 100);
}
