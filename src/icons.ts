const paths: Record<string, string> = {
  // Header & controls
  sun: "M12 2v2m0 16v2M2 12h2m16 0h2M5 5l1 1m12 12 1 1M5 19l1-1M18 6l1-1M17 12a5 5 0 1 1-10 0 5 5 0 1 1 10 0",
  moon: "M20 15A9 9 0 0 1 9 3a9 9 0 1 0 11 12Z",
  sound: "M3 9h4l5-4v14l-5-4H3ZM16 9q3 3 0 6m3-9q5 6 0 12",
  mute: "M3 9h4l5-4v14l-5-4H3Zm13 1 5 5m0-5-5 5",
  // Existing exercises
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
  // 5 new exercises
  schulte: "M3 3h18v18H3zM9 3v18m6-18v18M3 9h18M3 15h18M6 6h.01M12 12h.01M18 18h.01",
  trail: "M5 18a2 2 0 1 0 0 .01M12 6a2 2 0 1 0 0 .01M19 16a2 2 0 1 0 0 .01M6.5 16.5l4.5-9M13.5 7.5l4.5 7",
  shade: "M12 3a9 9 0 1 0 9 9h-9V3zM12 3a9 9 0 0 1 9 9",
  reflex: "M13 2 4 14h7l-1 8 9-12h-7l1-8z",
  pairs: "M4 4h7v7H4zM13 13h7v7h-7zM14 5h5v5h-5zM5 14h5v5H5z",
  // 12 distinct Memory Pairs symbols
  star: "M12 2.5l2.9 5.9 6.5.9-4.7 4.6 1.1 6.5L12 17.3l-5.8 3.1 1.1-6.5L2.6 9.3l6.5-.9L12 2.5z",
  heart: "M12 20.5S4 15.2 4 9.5A4.5 4.5 0 0 1 12 6.8 4.5 4.5 0 0 1 20 9.5c0 5.7-8 11-8 11z",
  bolt: "M13 2 4 14h7l-1 8 9-12h-7l1-8z",
  leaf: "M19 4C11 4 5 9.5 5 18c0 1 .2 2 .2 2s1 .2 2 .2C15.5 20.2 20 14 20 5c0-.6-.4-1-1-1zM5 19l9-9",
  diamond: "M12 2 21 12 12 22 3 12 12 2z",
  bell: "M18 15v-4a6 6 0 1 0-12 0v4l-2 2h16l-2-2zM10 19a2 2 0 0 0 4 0",
  crown: "M3 18h18l-2-10-4.5 4L12 6l-2.5 6L5 8l-2 10z",
  anchor: "M12 4a2 2 0 1 0 0 4 2 2 0 0 0 0-4zM12 8v12M8 11h8M5 14a7 7 0 0 0 14 0",
  flame: "M12 2c2 3.5 6 6.2 6 11a6 6 0 0 1-12 0c0-2.8 1.5-5 3-6.8-.2 2 .9 3.3 2 3.8-.5-3 .3-5.8 1-8z",
  key: "M8 14a4 4 0 1 1 3.7-5.5H21v3h-2v2h-3v-2h-4.3A4 4 0 0 1 8 14z",
  gem: "M6 3h12l4 6-10 12L2 9l4-6zM2 9h20M12 21L8 9l4-6 4 6-4 12z",
  clover: "M12 12a3.5 3.5 0 1 1 0-7 3.5 3.5 0 0 1 0 7zm0 0a3.5 3.5 0 1 1 7 0 3.5 3.5 0 0 1-7 0zm0 0a3.5 3.5 0 1 1-7 0 3.5 3.5 0 0 1 7 0zm0 0v8",
  // Room & UI icons
  dice: "M4 4h16v16H4zM8.5 8.5h.01M15.5 8.5h.01M12 12h.01M8.5 15.5h.01M15.5 15.5h.01",
  copy: "M8 8h12v12H8zM4 16V4h12",
  check: "M5 13l4 4L19 7",
  share: "M18 5a3 3 0 1 0-2.8 2M6 12a3 3 0 1 0 2.8-2M18 19a3 3 0 1 0-2.8-2M8.6 10.7l6.8-4.4M8.6 13.3l6.8 4.4",
  lock: "M6 11h12v9H6zM8 11V8a4 4 0 0 1 8 0v3",
  eye: "M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12zM12 9a3 3 0 1 0 0 6 3 3 0 0 0 0-6z",
  users: "M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2M9 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM22 21v-2a4 4 0 0 0-3-3.87M16 3.13a4 4 0 0 1 0 7.75",
  play: "M6 4l14 8-14 8V4z",
  plus: "M12 5v14M5 12h14",
  arrowRight: "M5 12h14M13 6l6 6-6 6",
  trophy: "M8 21h8M12 17v4M7 4h10v6a5 5 0 0 1-10 0V4zM7 6H4v2a3 3 0 0 0 3 3M17 6h3v2a3 3 0 0 1-3 3",
};

export const icon = (name: string, size = 24) =>
  `<svg aria-hidden="true" width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.85" stroke-linecap="round" stroke-linejoin="round"><path d="${paths[name] ?? paths.star}"/></svg>`;

export const flower = `<svg viewBox="-110 -110 220 220" aria-hidden="true">${Array.from({ length: 12 }, (_, i) => `<ellipse rx="23" ry="51" cy="-49" transform="rotate(${i * 30})" fill="${["#a398ff", "#cac2ff", "#98ead3", "#ffcc92"][Math.floor(i / 3)]}" stroke="#292452" stroke-width="2"/>`).join("")}<circle r="32" fill="#26234c"/><path fill="#fff5c3" d="M0-24Q2-2 24 0Q2 2 0 24Q-2 2-24 0Q-2-2 0-24"/></svg>`;
