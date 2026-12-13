const paths: Record<string, string> = {
  sun: "M12 2v2m0 16v2M2 12h2m16 0h2M5 5l1 1m12 12 1 1M5 19l1-1M18 6l1-1M17 12a5 5 0 1 1-10 0 5 5 0 1 1 10 0",
  moon: "M20 15A9 9 0 0 1 9 3a9 9 0 1 0 11 12Z",
  sound: "M3 9h4l5-4v14l-5-4H3ZM16 9q3 3 0 6m3-9q5 6 0 12",
  mute: "M3 9h4l5-4v14l-5-4H3Zm13 1 5 5m0-5-5 5",
  memory: "M4 4h6v6H4zM14 4h6v6h-6zM4 14h6v6H4zM17 14v6m-3-3h6",
  focus: "M4 9V4h5m6 0h5v5M4 15v5h5m6 0h5v-5M16 12a4 4 0 1 1-8 0 4 4 0 1 1 8 0",
  math: "M3 7h7M6.5 3.5v7M14 7h7M4 15l5 5m0-5-5 5m10-4h7m-7 4h7",
  series: "M3 19h6v-6h6V7h6m-4-4 4 4-4 4",
  missing: "M5 9V4h14v16H5v-5m5-6a2.3 2.3 0 1 1 3 2.2l-1 1V13m0 3v.1",
  orbit: "M12 2 2 12l10 10 10-10ZM7 12l5-5 5 5-5 5Z",
  sudoku: "M3 3h18v18H3zM9 3v18m6-18v18M3 9h18M3 15h18",
  wind: "M2 8h11a3 3 0 1 0-3-3M2 12h17a2.5 2.5 0 1 0-2-4M2 16h10a3 3 0 1 1-3 3",
  back: "M8 3 3 8l5 5M3 8h11a6 6 0 0 1 0 12H8",
  ink: "M12 3Q4 12 5 16a7.3 7.3 0 0 0 14 0Q20 12 12 3ZM9 15q0 2 2 3",
};
export const icon = (name: string) =>
  `<svg aria-hidden="true" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.85" stroke-linecap="round" stroke-linejoin="round"><path d="${paths[name]}"/></svg>`;
export const flower = `<svg viewBox="-110 -110 220 220" aria-hidden="true">${Array.from({ length: 12 }, (_, i) => `<ellipse rx="23" ry="51" cy="-49" transform="rotate(${i * 30})" fill="${["#a398ff", "#cac2ff", "#98ead3", "#ffcc92"][Math.floor(i / 3)]}" stroke="#292452" stroke-width="2"/>`).join("")}<circle r="32" fill="#26234c"/><path fill="#fff5c3" d="M0-24Q2-2 24 0Q2 2 0 24Q-2 2-24 0Q-2-2 0-24"/></svg>`;
