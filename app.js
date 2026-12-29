{
const E = Engine, H = E.H, MIN = 60e3, KEY = "power-hours-v1";
const $ = id => document.getElementById(id);
const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
const KINDS = [["🧹", "Cleaning"], ["🍽️", "Dishes"], ["🚶", "Walk"], ["🏋️", "Exercise"], ["🍳", "Cooking"], ["😴", "Sleep"], ["🎸", "Hobby"], ["📖", "Reading"], ["🧘", "Rest"], ["👥", "People"], ["🛒", "Errands"], ["🚿", "Shower"]];
const FEEL = [[3, "Sharp", "to the end"], [2, "Fading", "a little"], [1, "Spent", "pushed too far"]];

/* ---------- saved data ---------- */
const fresh = () => ({ v: 1, cfg: { ...E.DEFAULTS }, sessions: [], plans: [], recs: [], notes: [], kinds: [], active: null, demo: false });
const num = (v, d, a, b) => Number.isFinite(v) ? Math.min(b, Math.max(a, v)) : d;
const str = (v, n = 500) => typeof v === "string" ? v.slice(0, n) : "";
function clean(o) { // saved or pasted data is never trusted as it is
  if (!o || typeof o !== "object") return null;
  const f = fresh(), c = o.cfg || {}, D = E.DEFAULTS, arr = x => Array.isArray(x) ? x : [];
  const gapMin = num(c.gapMin, D.gapMin, 8, 72);
  f.cfg = { bend: Math.round(num(c.bend, D.bend, 0, 11)), target: num(c.target, D.target, 1, 8), gapMin, gapMax: Math.max(gapMin, num(c.gapMax, D.gapMax, 8, 76)), cool: num(c.cool, D.cool, 0.5, 6), look: str(c.look, 20) || D.look, chime: c.chime !== false };
  const block = x => x && Number.isFinite(x.start) && Number.isFinite(x.end) && x.end > x.start;
  f.sessions = arr(o.sessions).filter(block).map(x => ({ id: str(x.id, 40) || uid(), start: x.start, end: x.end, quality: [1, 2, 3].includes(x.quality) ? x.quality : 2, focus: str(x.focus, 120), park: str(x.park, 1000), wind: Math.round(num(x.wind, 0, 0, 4)) }));
  f.notes = arr(o.notes).filter(x => x && Number.isFinite(x.t) && str(x.text)).map(x => ({ id: str(x.id, 40) || uid(), t: x.t, text: str(x.text, 2000) }));
  f.plans = arr(o.plans).filter(block).map(x => ({ id: str(x.id, 40) || uid(), start: x.start, end: x.end, focus: str(x.focus, 120) }));
  f.recs = arr(o.recs).filter(x => x && Number.isFinite(x.t)).map(x => ({ t: x.t, e: str(x.e, 16), n: str(x.n, 40) }));
  f.kinds = arr(o.kinds).filter(Array.isArray).slice(0, 30).map(k => [str(k[0], 16), str(k[1], 40)]);
  const a = o.active;
  if (a && Number.isFinite(a.start)) f.active = { start: a.start, focus: str(a.focus, 120), park: str(a.park, 1000), nextCheck: num(a.nextCheck, 0, 0, 9e15), snooze: num(a.snooze, 0, 0, 9e15), fading: !!a.fading };
  f.demo = !!o.demo;
  return f;
}
let canSave = true;
function load() { try { return clean(JSON.parse(localStorage.getItem(KEY))) || fresh(); } catch { return fresh(); } }
let S = load(), undoTo = null;
function save() {
  try { localStorage.setItem(KEY, JSON.stringify(S)); canSave = true; }
  catch { if (canSave) toast("This browser is not saving your data. Copy a backup in Settings."); canSave = false; }
}
function change(fn, msg) { const before = JSON.stringify(S); fn(); save(); draw(); if (msg) toast(msg, before); }
addEventListener("storage", e => { if (e.key === KEY) { S = load(); draw(); tick(); } });

/* ---------- words ---------- */
const clock = t => { const d = new Date(t), m = d.getMinutes(); return (d.getHours() % 12 || 12) + (m ? ":" + String(m).padStart(2, "0") : "") + (d.getHours() < 12 ? " AM" : " PM"); };
const dayName = t => new Date(t).toLocaleDateString("en", { weekday: "short", day: "numeric", month: "short" });
const midnight = t => new Date(t).setHours(0, 0, 0, 0);
const when = t => { const d = Math.round((midnight(t) - midnight(Date.now())) / (24 * H)); return (d === 0 ? "today" : d === 1 ? "tomorrow" : d === -1 ? "yesterday" : dayName(t)) + " at " + clock(t); };
const span = (a, b) => { const x = clock(a), y = clock(b); return (x.slice(-2) === y.slice(-2) ? x.slice(0, -3) : x) + "–" + y; };
const dur = ms => { const m = Math.max(0, Math.round(ms / MIN)); return m < 60 ? m + " min" : Math.floor(m / 60) + " h" + (m % 60 ? " " + m % 60 + " min" : ""); };
const local = t => { const d = new Date(t), p = n => String(n).padStart(2, "0"); return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}`; };
const parse = v => { const t = new Date(v).getTime(); return Number.isFinite(t) ? t : NaN; };

/* ---------- what comes next ---------- */
function outlook(now = Date.now()) {
  const past = E.sorted(S.sessions).filter(s => s.start <= now), last = past[past.length - 1];
  const realEnd = S.active ? null : last ? last.end : null;
  let base = S.active ? Math.max(now, S.active.start + S.cfg.target * H) : realEnd;
  const plans = E.sorted(S.plans).filter(p => p.end > now);
  const r = E.rhythm(S.sessions, S.cfg);
  let ghost = E.predict(S.sessions, S.cfg, base, now);
  for (const p of plans) if (ghost && p.start < ghost.end + S.cfg.gapMin * H) ghost = E.predict(S.sessions, S.cfg, p.end, now);
  const next = plans[0] && (!ghost || plans[0].start < ghost.start) ? { ...plans[0], planned: true } : ghost;
  return { last, realEnd, ghost, next, r, level: E.battery(realEnd, r.gap, now), full: realEnd && Math.ceil((realEnd + r.gap * H) / (15 * MIN)) * 15 * MIN };
}

/* ---------- the five looks ---------- */
const LOOKS = [
  { id: "valley", name: "Valley", say: "A mountain lake under your real sky", tex: "valley.webp", w: [28, 24], past: 5, round: true },
  { id: "window", name: "Window", say: "A dark room, the city, rain on the glass", tex: "room.webp", tex2: "city.webp", w: [22, 20], past: 3, round: false },
  { id: "ink", name: "Ink", say: "Brush and paper, one red accent", tex: "ink.webp", w: [26, 23], past: 6, round: true, sway: true },
  { id: "contour", name: "Contour", say: "A weather map drawn by the wind", tex: null, w: [22, 20], past: 5, round: false },
  { id: "light", name: "Light", say: "Only colour, slowly changing", tex: null, w: [34, 28], past: 12, round: true, left: true }
];
const PAL = { // [when the sky behind is dark, when it is light]
  valley: [{ ink: "#f3f6f7", soft: "#c9d3d8", hot: "#f07a45", hotInk: "#1c0d06", mid: "#e6c39f", cool: "#8fb6c6", full: "#a9cba6", halo: "#0a1a26d9", panel: "#0d171ecf", tile: "#ffffff17", tile2: "#ffffff2b", field: "#060c1299", line: "#ffffff2e", sheet: "#121d24" }],
  window: [{ ink: "#f4f0e8", soft: "#cdc5b7", hot: "#f0a63f", hotInk: "#1d1205", mid: "#d8b98d", cool: "#8ba9b8", full: "#c2cfae", halo: "#121418d9", panel: "#151311", tile: "#ffffff12", tile2: "#ffffff24", field: "#00000059", line: "#ffffff29", sheet: "#191714" }],
  ink: [{ ink: "#ece6d9", soft: "#bdb6a8", hot: "#df6146", hotInk: "#1a0804", mid: "#c9a08c", cool: "#8d9ba4", full: "#a3b3a0", halo: "#15161fcc", panel: "", tile: "#ffffff12", tile2: "#ffffff24", field: "#0000004d", line: "#ece6d940", sheet: "#1d1c24" },
    { ink: "#1b1a1c", soft: "#403b36", hot: "#b3311b", hotInk: "#ffffff", mid: "#b9806b", cool: "#6f7f89", full: "#55685a", halo: "#f3efe4cc", panel: "", tile: "#1b1a1c12", tile2: "#1b1a1c24", field: "#ffffff8c", line: "#1b1a1c40", sheet: "#f4efe4" }],
  contour: [{ ink: "#dbe7ef", soft: "#a6b8c4", hot: "#ff7f4d", hotInk: "#1d0b03", mid: "#d8b183", cool: "#5fabca", full: "#74c3a2", halo: "#0b111dcc", panel: "", tile: "#dbe7ef14", tile2: "#dbe7ef29", field: "#00000059", line: "#dbe7ef4d", sheet: "#111b2a" },
    { ink: "#14222c", soft: "#2f404b", hot: "#bd3f18", hotInk: "#ffffff", mid: "#b98d5c", cool: "#2f7391", full: "#2f6f5b", halo: "#e6ececcc", panel: "", tile: "#14222c14", tile2: "#14222c26", field: "#ffffff8c", line: "#14222c59", sheet: "#ebf0f0" }],
  light: [{ ink: "#f6f4f7", soft: "#d8d4df", hot: "#ff9478", hotInk: "#260b05", mid: "#f0cdbd", cool: "#a9c1e4", full: "#bfe3d2", halo: "#0a102059", panel: "#1218278c", tile: "#ffffff1c", tile2: "#ffffff30", field: "#00000047", line: "#ffffff38", sheet: "#1b2134" },
    { ink: "#14202a", soft: "#2e3e4a", hot: "#a93220", hotInk: "#ffffff", mid: "#c08a76", cool: "#2f6688", full: "#2c6652", halo: "#ffffff40", panel: "#ffffff70", tile: "#14202a14", tile2: "#14202a26", field: "#ffffff80", line: "#14202a3d", sheet: "#eef3f6" }]
};
const hash = location.hash.slice(1); if (LOOKS.some(l => l.id === hash)) S.cfg.look = hash;
const look = () => LOOKS.find(l => l.id === S.cfg.look) || LOOKS[0];
let C = PAL.valley[0], HEAT, CHARGE, tone0 = "", paper = "#111";
const css = Live.css, alpha = (hex, a) => hex.slice(0, 7) + Math.round(Math.min(1, Math.max(0, a)) * 255).toString(16).padStart(2, "0");
const scene = (() => { try { return Scene($("sky")); } catch (e) { console.warn("Sky", e); return null; } })();

/* The live sky: real clock, real sun, real weather. */
function paintSky() {
  if (G) Live.frame = G.big ? [G.L.left ? (G.xL - G.rx) / G.W : .03, G.L.left ? .97 : (G.xR + G.rx) / G.W] : [.07, .93];
  const L = look(), i = LOOKS.indexOf(L), m = Live.moment(i), key = L.id + m.dark, st = document.body.style; paper = m.paper;
  st.setProperty("--paper", m.paper); st.setProperty("--z", `rgb(${m.u.Z.map(v => Math.round(v * 255))})`); st.setProperty("--h", `rgb(${m.u.H.map(v => Math.round(v * 255))})`);
  if (scene) scene.set({ ...m.u, tex: L.tex, tex2: L.tex2 });
  if (key !== tone0) {
    tone0 = key; C = PAL[L.id][m.dark ? 0 : 1] || PAL[L.id][0]; HEAT = Live.ramp([[0, C.cool], [.5, C.mid], [1, C.hot]]); CHARGE = Live.ramp([[0, C.cool], [1, C.full]]);
    for (const k in C) st.setProperty("--" + k, C[k] || (k === "panel" ? "var(--paper)" : "")); st.colorScheme = m.dark ? "dark" : "light"; document.body.dataset.look = L.id;
    if (G) draw();
    if (scene && !matchMedia("(prefers-reduced-motion:reduce)").matches) for (const e of [$("sky"), $("app")]) e.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 600, easing: "ease-out" });
  }
  document.querySelector("meta[name=theme-color]").content = m.paper; liveLine();
}
function skyWords() {
  const w = Live.weather(), on = Live.hand || Live.status === "live"; return on ? [w.temp == null ? "" : Math.round(w.temp) + "°", w.name].filter(Boolean).join(" ") : "";
}
function sunWords(now = Live.time()) { // the next thing the sun does
  const s = Live.sunDay(now), n = s.set && s.set < now ? Live.sunDay(now + 24 * H) : s; if (!n.rise) return "";
  return now < n.rise ? "Sunrise " + clock(n.rise) : "Sunset " + clock(n.set);
}
function liveLine() {
  const t = Live.time(), pre = Live.preview != null || Live.hand; $("lvTime").textContent = clock(Math.floor(t / MIN) * MIN);
  $("lvSky").textContent = [pre ? "Preview" : Live.place.name, skyWords(), !skyWords() || innerWidth >= 900 ? sunWords() : ""].filter(Boolean).join(", ");
  $("liveBtn").setAttribute("aria-label", `${$("lvTime").textContent}, ${$("lvSky").textContent}. Sky and place`);
}
Live.onchange = () => { paintSky(); if (G) drawRoad(); if (sheet.open && $("skyNow")) skyNow(); };

/* ---------- line icons ---------- */
const ICON = { "🧹": "M15 3l-4 9M7 12h8l2 8H5zM9.500 16.500V20M12.500 16.500V20", "🍽️": "M12 4a8 8 0 1 0 0 16 8 8 0 0 0 0-16zM12 8.500a3.500 3.500 0 1 0 0 7 3.500 3.500 0 0 0 0-7z", "🚶": "M13 3.200a1.600 1.600 0 1 0 0 3.200 1.600 1.600 0 0 0 0-3.200zM12.500 9l-1.500 5 3 2.500L15 21M11 14l-3 7M12.500 9L9 10.500 8 14M12.500 9l2 3 3 1", "🏋️": "M7 7v10M3.500 9.500v5M17 7v10M20.500 9.500v5M7 12h10", "🍳": "M5 10h14v7a3 3 0 0 1-3 3H8a3 3 0 0 1-3-3zM2.500 10h19M9 6.500V4M15 6.500V4", "😴": "M20 14A8.200 8.200 0 1 1 10 4a6.500 6.500 0 0 0 10 10z", "🎸": "M9 18V6l11-2v12M9 18a3 3 0 1 1-6 0 3 3 0 0 1 6 0zM20 16a3 3 0 1 1-6 0 3 3 0 0 1 6 0z", "📖": "M12 6.500C10 5 7 4.500 3.500 4.500v13C7 17.500 10 18 12 19.500c2-1.500 5-2 8.500-2v-13C17 4.500 14 5 12 6.500zM12 6.500v13", "🧘": "M5 9h11v5a5 5 0 0 1-5 5h-1a5 5 0 0 1-5-5zM16 10h1.500a2.500 2.500 0 0 1 0 5H16M8.500 6V3.500M12.500 6V3.500", "👥": "M9 5a3.200 3.200 0 1 0 0 6.400A3.200 3.200 0 0 0 9 5zM2.500 20c0-4 3-6 6.500-6s6.500 2 6.500 6M16 5.500a3 3 0 0 1 0 5.600M18 14.500c2.200.8 3.500 2.600 3.500 5.500", "🛒": "M6 8h12l1 12H5zM9 10V7a3 3 0 0 1 6 0v3", "🚿": "M12 3.500c4 5 6 7.700 6 10.500a6 6 0 0 1-12 0c0-2.800 2-5.500 6-10.500z", note: "M5 4h14v11l-5 5H5zM14 20v-5h5M9 9h6M9 13h3", power: "M12 3v9M7 6.500a7.500 7.500 0 1 0 10 0", plan: "M4 6h16v14H4zM4 10h16M8 3.500V7M16 3.500V7", ghost: "M12 4a8 8 0 1 0 0 16 8 8 0 0 0 0-16zM12 8v4l3 2", erase: "M6 6l12 12M18 6L6 18" };
const ic = (e, s = 22) => ICON[e] ? `<svg viewBox="0 0 24 24" width="${s}" height="${s}" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${ICON[e]}"/></svg>` : `<span class="own" aria-hidden="true">${esc(e)}</span>`;

/* ---------- the road ---------- */
let G = null, extraDays = 0;
const rnd = (k, i) => { const v = Math.sin(k * 127.1 + i * 311.7) * 43758.5453; return v - Math.floor(v); };
function geometry() {
  const now = Date.now(), W = Math.max(300, $("road").clientWidth), hgt = $("road").clientHeight || 700, big = innerWidth >= 900, b = S.cfg.bend, L = look();
  const firsts = [...S.sessions.map(s => s.start), ...S.recs.map(r => r.t), ...S.notes.map(n => n.t)], lasts = S.plans.map(p => p.end);
  const oldest = Math.min(now - 2 * 24 * H, ...firsts), from = Math.max(oldest, now - (14 + extraDays) * 24 * H);
  const even = k => k - (((k % 2) + 2) % 2);
  const lo = even(E.rowOf(from, b)), hi = even(E.rowOf(Math.max(now + 10 * 24 * H, ...lasts), b)) + 1;
  // Six half-day rows fill the screen at most, so never more than 4 days are in sight.
  const g = { W, hgt, big, b, lo, hi, now, L, more: oldest < from, rowH: Math.max(big ? 128 : 122, Math.ceil(hgt / 6)) }, side = $("panel").offsetWidth;
  g.rx = big ? Math.min(74, g.rowH * .5) : 31; g.w = L.w[big ? 0 : 1];
  g.xL = g.rx + (big ? (L.left ? side + 78 : 44) : 24); g.xR = W - g.rx - (big ? (L.left ? 44 : side + 72) : 24); g.len = g.xR - g.xL;
  g.h = (hi - lo + 1) * g.rowH;
  g.y = k => (hi - k + 0.5) * g.rowH;
  g.xAt = (k, f) => k % 2 ? g.xR - f * g.len : g.xL + f * g.len;
  g.yAt = (k, f) => g.y(k) + (L.sway ? g.rowH * .045 * Math.sin(Math.PI * f) ** 2 * Math.sin(6.28 * f * (1 + .35 * rnd(k, 1)) + 6.28 * rnd(k, 2)) : 0); // the brush is not a ruler
  g.pt = t => { const p = E.locate(t, b); return { ...p, x: g.xAt(p.row, p.frac), y: g.yAt(p.row, p.frac) }; };
  g.walk = (t0, t1) => { // points along the road, each with its time
    const a = E.locate(t0, b), z = E.locate(t1, b), out = [];
    for (let k = a.row; k <= z.row; k++) {
      const f0 = k === a.row ? a.frac : 0, f1 = k === z.row ? z.frac : 1, n = Math.max(1, Math.ceil((f1 - f0) * g.len / 6));
      for (let i = 0; i <= n; i++) { const f = f0 + (f1 - f0) * i / n; out.push([g.xAt(k, f), g.yAt(k, f), E.timeAt(k, f, b)]); }
      if (k < z.row) { const odd = k % 2, x = odd ? g.xL : g.xR, mid = g.y(k) - g.rowH / 2, t = E.rowStart(k + 1, b); for (let i = 1; i < 16; i++) { const q = Math.PI * i / 16; out.push([x + (odd ? -1 : 1) * g.rx * Math.sin(q), mid + g.rowH / 2 * Math.cos(q), t]); } }
    }
    return out;
  };
  g.time = (x, y) => { const k = Math.min(hi, Math.max(lo, hi - Math.floor(y / g.rowH))); return E.timeAt(k, k % 2 ? (g.xR - x) / g.len : (x - g.xL) / g.len, b); };
  return g;
}
const line = p => "M" + p.map(q => q[0].toFixed(1) + " " + q[1].toFixed(1)).join("L");
const stroke = (d, c, w, x = "", cap = "round") => `<path d="${d}" fill="none" stroke="${c}" stroke-width="${w}" stroke-linecap="${cap}" stroke-linejoin="round" ${x}/>`;
function cut(p, a, z) { // shorten a line by a at its start and z at its end
  const L = [0]; for (let i = 1; i < p.length; i++) L.push(L[i - 1] + Math.hypot(p[i][0] - p[i - 1][0], p[i][1] - p[i - 1][1]));
  const all = L[L.length - 1]; z = all - z; if (z <= a) a = z = all / 2;
  const at = d => { let i = 1; while (i < L.length - 1 && L[i] < d) i++; const f = (d - L[i - 1]) / ((L[i] - L[i - 1]) || 1); return p[i - 1].map((v, j) => v + (p[i][j] - v) * f); };
  return { all, pts: [at(a), ...p.filter((_, i) => L[i] > a && L[i] < z), at(z)] };
}
// Draws a line in many small strokes, so its colour and width can change along the way.
function shade(p, colour, width, extra = "", cap = "round") {
  const out = []; let from = 0, was = null;
  for (let i = 1; i < p.length; i++) {
    const c = colour(p[i]), w = width(p[i]), key = c + w;
    if (was && key !== was.key) { out.push(stroke(line(p.slice(from, i)), was.c, was.w, extra, cap)); from = i - 1; }
    if (!was || key !== was.key) was = { key, c, w };
  }
  if (was) out.push(stroke(line(p.slice(from)), was.c, was.w, extra, cap));
  return out.join("");
}
// The outline of a stretch of road, w wide, with round, square or brushed ends.
let clips = 0;
function ribbon(p, wide, round, brush) {
  const w = typeof wide === "function" ? 0 : wide, at = q => w || wide(q);
  p = p.filter((q, i) => !i || Math.hypot(q[0] - p[i - 1][0], q[1] - p[i - 1][1]) > .05); if (p.length < 2) p = [[p[0][0] - .5, p[0][1]], [p[0][0] + .5, p[0][1]]];
  const a = [], b = [], n = p.length - 1;
  p.forEach((q, i) => { const s = p[Math.max(0, i - 1)], e = p[Math.min(n, i + 1)], l = Math.hypot(e[0] - s[0], e[1] - s[1]) || 1, nx = (s[1] - e[1]) / l, ny = (e[0] - s[0]) / l, j = k => brush ? (rnd(Math.round(q[0] / 22), k) - .5) * 1.3 : 0; a.push([q[0] + nx * (at(q) / 2 + j(3)), q[1] + ny * (at(q) / 2 + j(3))]); b.unshift([q[0] - nx * (at(q) / 2 + j(4)), q[1] - ny * (at(q) / 2 + j(4))]); });
  const cap = q => round ? `A${w / 2} ${w / 2} 0 0 0 ${q[0].toFixed(1)} ${q[1].toFixed(1)}` : `L${q[0].toFixed(1)} ${q[1].toFixed(1)}`;
  return line(a) + cap(b[0]) + line(b).replace("M", "L") + cap(a[0]) + "Z";
}
function block(s, style, label, attrs) {
  const L = G.L, raw = G.walk(s.start, Math.max(s.start + 1, s.end - 1)), full = cut(raw, 0, 0).all, w = Math.min(G.w, Math.max(8, full)), cap = L.round ? w / 2 : 0, { pts } = cut(raw, cap, cap), d = ribbon(pts, w, L.round, L.id === "ink");
  const solid = style === "done", hollow = L.id === "ink" || L.id === "contour" ? paper : C.sheet;
  let shape = stroke(line(pts), "transparent", 44);
  if (solid && L.id === "window") shape += stroke(line(pts), C.hot, w + 16, 'opacity=".16"', "butt") + stroke(line(pts), C.hot, w + 7, 'opacity=".2"', "butt");
  shape += solid ? `<path class="hit" d="${d}" fill="${C.hot}"/>`
    : `<path d="${d}" fill="${hollow}" opacity=".86"/>${L.id === "contour" && style !== "ghost" ? `<path d="${d}" fill="url(#hatch)"/>` : ""}<path class="hit" d="${d}" fill="${style === "ghost" ? "none" : alpha(C.hot, .2)}" stroke="${style === "ghost" ? C.ink : C.hot}" stroke-width="1.5" ${style === "ghost" ? 'stroke-dasharray="3 5" stroke-opacity=".8"' : ""}/>`;
  const a = E.locate(s.start, G.b), z = E.locate(s.end - 1, G.b), ends = a.row === z.row ? [[a.row, a.frac, z.frac]] : [[a.row, a.frac, 1], [z.row, 0, z.frac]];
  const [k, f0, f1] = ends.sort((m, n) => (n[2] - n[1]) - (m[2] - m[1]))[0], fm = (f0 + f1) / 2, room = (f1 - f0) * G.len - (s.id ? 26 : 0);
  const x = G.xAt(k, fm), y = G.yAt(k, fm), tilt = L.sway ? Math.atan((G.yAt(k, fm + .02) - G.yAt(k, fm - .02)) / (G.xAt(k, fm + .02) - G.xAt(k, fm - .02))) * 57.3 : 0;
  const grips = !s.id || style === "drag" || full < 40 ? "" : ["start", "end"].map(e => { const i = e === "start" ? 0 : raw.length - 1, c = cut(raw, 8, 8).pts, q = e === "start" ? c[0] : c[c.length - 1]; return `<g data-grip="${e}"><circle cx="${raw[i][0].toFixed(1)}" cy="${raw[i][1].toFixed(1)}" r="19" fill="transparent"/><path d="M${q[0].toFixed(1)} ${(q[1] - 5).toFixed(1)}v10" stroke="${solid ? C.hotInk : C.hot}" stroke-width="2" stroke-linecap="round" opacity=".75" pointer-events="none"/></g>`; }).join("");
  const em = L.id === "contour" ? 7.9 : 7.3, short = span(s.start, s.end), tiny = short.replace(/ [AP]M/g, ""), t = label && room > label.length * em + 12 ? label : room > short.length * em + 4 ? short : room > tiny.length * em + 2 ? tiny : "";
  return `<g ${attrs || ""}>${shape}<text class="on" transform="translate(${x.toFixed(1)} ${y.toFixed(1)}) rotate(${tilt.toFixed(1)})" y="4.500" text-anchor="middle" font-size="13" font-weight="600" fill="${solid ? C.hotInk : C.ink}" pointer-events="none">${esc(t)}</text>${grips}</g>`;
}
const btn = (kind, id, label) => `data-${kind}="${esc(id)}" role="button" tabindex="0" aria-label="${esc(label)}"`;

// How light it really is at a moment, 0 to 1, from the height of the sun where you are.
const daylight = t => { const a = SkyData.sun(t, Live.place.lat, Live.place.lon).alt, f = Math.min(1, Math.max(0, (a + 7) / 13)); return Math.round(f * f * (3 - 2 * f) * 10) / 10; };
function track(p) { // the road itself is brighter where there is daylight
  const id = G.L.id, sun = q => q[3] ?? (q[3] = daylight(q[2])), W = () => 1;
  if (id === "valley") return stroke(line(p), C.halo, 15, 'opacity=".35"') + shade(p, q => alpha(C.ink, .12 + .24 * sun(q)), () => 12, "", "butt") + stroke(line(p), C.ink, 1.2, 'opacity=".6"');
  if (id === "window") return stroke(line(p), C.halo, 7, 'opacity=".5"') + shade(p, q => alpha(C.ink, .32 + .6 * sun(q)), () => 2, "", "butt") + shade(p, q => alpha("#ffe2b0", .03 + .1 * sun(q)), () => 11, "", "butt");
  if (id === "ink") { const deep = Live.ramp([[0, hexOf(paper)], [1, C.ink]]); return shade(p, q => css(deep(.62 - .3 * sun(q))), q => Math.round((2.2 + 4.6 * (1 - sun(q)) + 1.6 * rnd(Math.round(q[0] / 26), Math.round(q[1] / 40))) * 2) / 2); }
  if (id === "contour") { const fill = Live.ramp([[0, hexOf(paper)], [1, C.ink]]); return stroke(line(p), C.ink, 13, "", "butt") + shade(p, q => css(fill(.42 * (1 - sun(q)))), () => 11, "", "butt"); }
  return shade(p, q => alpha(C.ink, .08 + .13 * sun(q)), () => G.w, "", "butt");
}
const hexOf = c => "#" + c.match(/\d+/g).slice(0, 3).map(v => (+v).toString(16).padStart(2, "0")).join("");
const SUNUP = "M-7 3h14M-4.500 3a4.500 4.500 0 0 1 9 0M0 -9v4.500M-2.500 -6.800L0 -9.300 2.500 -6.800", SUNDOWN = "M-7 3h14M-4.500 3a4.500 4.500 0 0 1 9 0M0 -9.500v4.500M-2.500 -7.200L0 -4.700 2.500 -7.200";
function drawRoad() {
  const old = G, road = $("road"), top = road.scrollTop;
  G = geometry();
  const { W, lo, hi, now, rowH, b, big, L } = G, o = outlook(now), out = [], cap = L.round ? "round" : "butt";
  const t0 = E.rowStart(lo, b), t1 = E.rowStart(hi + 1, b) - 1, inView = s => s.end > t0 && s.start < t1;
  out.push(`<defs><pattern id="hatch" width="6" height="6" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><path d="M0 0V6" stroke="${C.hot}" stroke-width="1.6" stroke-opacity=".45"/></pattern></defs>`, track(G.walk(t0, t1)));

  // The travelled road carries its temperature: hot after power, then cool, then recharged.
  const past = E.sorted(S.sessions), starts = [...past.map(s => s.start), ...S.recs.map(r => r.t), ...(S.active ? [S.active.start] : [])], first = Math.max(t0, Math.min(Infinity, ...starts));
  const energy = t => { let last = null; for (const s of past) { if (s.end <= t) last = s; else break; } return E.energyAt(t, last, S.cfg, o.r.gap); };
  const tone = p => { const e = energy(p[2]); return css(e.heat > 0 ? HEAT(Math.ceil(e.heat * 60) / 60) : CHARGE(Math.round(e.charge * 40) / 40)); };
  if (first < now) out.push(shade(G.walk(first, now), tone, () => L.past, "", cap));
  const cooling = (s, until, faint) => { // the stretch right after a power block, narrowing as it cools
    const hrs = E.coolHours(s, S.cfg), end = Math.min(t1, s.end + hrs * H, until); if (end - s.end < 5 * MIN || s.end < t0) return "";
    const p = G.walk(s.end, end), heat = q => Math.max(0, 1 - (q[2] - s.end) / (hrs * H)), c = q => css(HEAT(Math.ceil(heat(q) * 60) / 60));
    const id = "taper" + clips++; return `<clipPath id="${id}"><path d="${ribbon(p, q => (faint ? .5 : L.past) + (G.w * .72 - (faint ? .5 : L.past)) * heat(q) ** 1.7)}"/></clipPath><g pointer-events="none" clip-path="url(#${id})" ${faint ? 'opacity=".45"' : ""}>` + shade(p, c, () => G.w) + "</g>";
  };
  for (const s of past.filter(s => s.end < t1)) { const nx = past.find(x => x.start >= s.end); out.push(cooling(s, Math.min(now, nx ? nx.start : Infinity))); }

  // Real sunrise and sunset sit on the road; hour labels make way for them.
  const suns = [], low = G.w / 2 + 20;
  for (let k = lo; k <= hi; k += 2) { const s = Live.sunDay(E.atHour(E.rowStart(k, b), 0, 12)); if (s.rise) suns.push([s.rise, SUNUP], [s.set, SUNDOWN]); }
  for (const [t, d] of suns) {
    if (t < t0 || t > t1) continue; const p = G.pt(t), x = Math.min(G.xR - 8, Math.max(G.xL - G.rx + 68, p.x)); p.t = x; suns[t] = p;
    out.push(`<g pointer-events="none"><path d="M${p.x.toFixed(1)} ${(p.y - G.w / 2 - 3).toFixed(1)}v${G.w + 6}" stroke="${C.ink}" stroke-width="1.2" opacity=".75"/><g transform="translate(${(x - (L.id === "contour" ? 43 : 41)).toFixed(1)} ${(p.y + low - 3.500).toFixed(1)}) scale(.95)"><path d="${d}" fill="none" stroke="${C.ink}" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round"/></g><text x="${(x + 4).toFixed(1)}" y="${(p.y + low).toFixed(1)}" text-anchor="middle" font-size="13" font-weight="600" fill="${C.ink}">${clock(t)}</text></g>`);
  }
  const marks = suns.map(([t]) => suns[t]).filter(Boolean);
  for (let k = lo; k <= hi; k++) {
    for (let h = 1; h < 12; h++) {
      const x = G.xAt(k, h / 12), y = G.yAt(k, h / 12);
      if (h % 3 && L.id !== "contour" && marks.some(m => m.row === k && Math.abs(m.t - x) < 50)) continue;
      if (h % 3) out.push(L.id === "contour" ? `<path d="M${x.toFixed(1)} ${(y + 7).toFixed(1)}v5" stroke="${C.ink}" opacity=".6"/>` : `<circle cx="${x.toFixed(1)}" cy="${(y + low - 5).toFixed(1)}" r="1.200" fill="${C.ink}" opacity=".55"/>`);
      else if (!marks.some(m => m.row === k && Math.abs(m.t - x) < 66)) out.push(`<text x="${x.toFixed(1)}" y="${(y + low).toFixed(1)}" text-anchor="middle" font-size="13" fill="${C.ink}">${clock(E.timeAt(k, h / 12, b))}</text>`);
    }
    const s = E.rowStart(k, b), y = G.y(k) + rowH / 2;
    if (k % 2) out.push(`<text x="${G.xR + G.rx - 16}" y="${y + 5}" text-anchor="end" font-size="13" fill="${C.ink}">${clock(s)}</text>`);
    else {
      const today = now >= s && now < E.rowStart(k + 2, b), name = new Date(s).toLocaleDateString("en", { weekday: big ? "long" : "short" });
      out.push(`<text class="day" x="${G.xL - G.rx + 16}" y="${y + 6}" fill="${C.ink}">${today ? "Today" : name} ${new Date(s).getDate()}</text>`);
    }
  }

  // Recovery: hours in a row with the same activity become one stop on the road.
  const runs = [];
  for (const r of [...S.recs].sort((x, y) => x.t - y.t)) {
    if (r.t + H <= t0 || r.t >= t1) continue;
    const p = runs.find(q => q.e === r.e && q.n === r.n && q.end === r.t);
    if (p) p.end = r.t + H; else runs.push({ ...r, end: r.t + H });
  }
  for (const r of runs) if (r.end - r.t > H) out.push(stroke(line(cut(G.walk(Math.max(t0, r.t), Math.min(t1, r.end)), 5, 5).pts), C.ink, 2, 'opacity=".7"'));
  for (const p of S.plans.filter(inView)) {
    const missed = p.end < now;
    out.push(missed ? "" : cooling(p, Infinity, true), `<g ${missed ? 'opacity=".5"' : ""}>` + block(p, "plan", p.focus, btn("plan", p.id, `${missed ? "Missed plan" : "Planned"} ${dayName(p.start)}, ${span(p.start, p.end)}`)) + "</g>");
  }
  if (o.ghost && o.ghost.start < t1) out.push(cooling(o.ghost, Infinity, true), block(o.ghost, "ghost", "Next " + span(o.ghost.start, o.ghost.end), btn("ghost", "1", `Predicted next power hours, ${when(o.ghost.start)}`)));
  const paced = E.wellPaced(S.sessions, S.cfg);
  for (const s of S.sessions.filter(inView)) out.push(block(s, "done", s.focus, btn("session", s.id, `Power hours ${dayName(s.start)}, ${span(s.start, s.end)}${paced.ids.has(s.id) ? ", well paced" : ""}`)));
  if (S.active) out.push(block({ start: S.active.start, end: Math.max(S.active.start + S.cfg.target * H, now) }, "plan", "", 'pointer-events="none"'), block({ start: S.active.start, end: Math.max(now, S.active.start + MIN) }, "done", "", btn("active", "1", "Power hours running, open the timer")));
  for (const s of S.sessions) if (paced.ids.has(s.id) && inView(s)) { const p = G.pt(s.end - Math.min(H / 4, (s.end - s.start) / 2)); out.push(`<circle cx="${p.x.toFixed(1)}" cy="${(p.y - G.w / 2 - 8).toFixed(1)}" r="3" fill="${C.ink}" pointer-events="none"/>`); }
  const placed = [], stops = [...runs, ...S.notes.filter(n => n.t >= t0 && n.t < t1).map(n => ({ t: n.t, end: n.t, e: "note", note: n }))], R = 15, face = L.id === "ink" || L.id === "contour" ? paper : C.sheet;
  for (const r of stops) {
    const mid = G.pt(Math.min(t1, Math.max(t0, (r.t + r.end) / 2)));
    const near = placed.filter(p => p.row === mid.row && Math.abs(p.x - mid.x) < 32), up = near.some(p => !p.up) && !near.some(p => p.up);
    placed.push({ row: mid.row, x: mid.x, up });
    const x = mid.x, y = mid.y - (up ? 33 : 0), shape = L.id === "contour" ? `<rect class="hit" x="${(x - R + 1).toFixed(1)}" y="${(y - R + 1).toFixed(1)}" width="${2 * R - 2}" height="${2 * R - 2}"` : `<circle class="hit" cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="${R}"`;
    out.push(`<g color="${C.ink}" ${r.note ? btn("note", r.note.id, `Note, ${when(r.t)}: ${r.note.text.slice(0, 60)}`) : btn("rec", r.t, `${r.n}, ${dayName(r.t)}, ${span(r.t, r.end)}`)}><circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="21" fill="transparent"/>${shape} fill="${r.note ? C.ink : face}" stroke="${C.ink}" stroke-opacity=".7" stroke-width="1.2"/>${ICON[r.e] ? `<path transform="translate(${(x - 9).toFixed(1)} ${(y - 9).toFixed(1)}) scale(.75)" d="${ICON[r.e]}" fill="none" stroke="${r.note ? face : C.ink}" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"/>` : `<text class="on" x="${x.toFixed(1)}" y="${(y + .5).toFixed(1)}" text-anchor="middle" dominant-baseline="central" font-size="14" fill="${C.ink}">${esc(r.e)}</text>`}</g>`);
  }
  const m = G.pt(now), aura = S.active ? C.hot : tone([0, 0, now]);
  out.push(`<g pointer-events="none" transform="translate(${m.x.toFixed(1)} ${m.y.toFixed(1)})"><circle class="pulse" r="21" fill="${aura}" opacity=".35"/><circle r="11" fill="${face}" stroke="${C.ink}" stroke-width="2"/><circle r="5.500" fill="${aura}"/>${placed.some(p => p.up && p.row === m.row && Math.abs(p.x - m.x) < 42) ? "" : `<text y="${-G.w / 2 - 12}" text-anchor="middle" font-size="13" font-weight="600" fill="${C.ink}">Now</text>`}</g><g id="drag"></g>`);
  const svg = $("svg"); svg.setAttribute("viewBox", `0 0 ${W} ${G.h}`); svg.style.height = G.h + "px"; svg.innerHTML = out.join("");
  $("older").hidden = !G.more;
  if (!old || old.W !== G.W || old.b !== b || old.rowH !== rowH) toNow(); else road.scrollTop = top + (G.hi - old.hi) * rowH;
}
const nowTop = () => G.pt(Date.now()).y - (G.hgt - (G.big ? 0 : $("panel").offsetHeight)) * 0.6;
function toNow(smooth) { $("road").scrollTo({ top: nowTop(), behavior: smooth && !matchMedia("(prefers-reduced-motion:reduce)").matches ? "smooth" : "auto" }); }

/* ---------- panel ---------- */
const kinds = () => [...KINDS, ...S.kinds];
function favourites() {
  const n = {}; S.recs.forEach(r => n[r.e + r.n] = (n[r.e + r.n] || 0) + 1);
  return kinds().map((k, i) => [k, n[k[0] + k[1]] || 0, i]).sort((a, b) => b[1] - a[1] || a[2] - b[2]).slice(0, 5).map(x => x[0]);
}
function rhythmHTML(o) {
  const st = E.wellPaced(S.sessions, S.cfg), n = S.sessions.length, r = o.r;
  const avg = n ? S.sessions.reduce((a, s) => a + s.end - s.start, 0) / n : 0;
  return `<div class="facts"><h2>Your rhythm</h2><dl><dt>Well-paced sessions</dt><dd>${st.total} of ${n}</dd>${n ? `<dt>Average session</dt><dd>${dur(avg)}</dd>` : ""}<dt>Recovery used to predict</dt><dd>${Math.round(r.gap)} h</dd>${r.learned ? `<dt>Your best start</dt><dd>${clock(E.atHour(Date.now(), 0, Math.round(r.bestHour * 4) / 4))}</dd>` : ""}</dl>
  ${r.learned ? `<p class="note">Predicted from your last ${r.count} recoveries. Those before your sharpest sessions count most.</p>` : `<div class="meter"><i style="width:${r.count / r.need * 100}%"></i></div><p class="note">Learning your rhythm: ${r.count} of ${r.need} recoveries seen. Until then it assumes ${Math.round(r.gap)} h.</p>`}
  <div><div class="legend"></div><div class="legendT"><span>Hot</span><span>Cooled</span><span>Recharged</span></div></div>
  <p class="note">A dot above a session means you stopped on time and came in rested.</p></div>`;
}
function drawPanel() {
  const now = Date.now(), o = outlook(now), orb = $("orb"), pct = Math.floor(o.level * 100), a = S.active;
  const blank = !S.sessions.length && !S.plans.length && !S.recs.length && !S.notes.length && !a;
  $("demoBar").hidden = !S.demo && !blank;
  $("demoText").textContent = S.demo ? "Example week" : "New here?"; $("demoBtn").textContent = S.demo ? "Clear it" : "See an example week";
  const coolEnd = o.realEnd && o.last ? o.last.end + E.coolHours(o.last, S.cfg) * H : 0, cooling = !a && now < coolEnd;
  const next = o.next && (o.next.start - now < 16 * MIN && !o.next.planned ? "" : `${o.next.planned ? "Planned" : "Next power"} ${when(o.next.start)}`);
  const run = a ? (now - a.start) / (S.cfg.target * H) : 0, num = ms => dur(ms).replace(/(\d+) (h|min)/g, (_, n, u) => `${n}<i>${u === "h" ? "h" : "m"}</i>`);
  const [mode, big, title, sub] = a ? ["hot", num(now - a.start), "In your power hours", `Stop by ${clock(a.start + S.cfg.target * H)}`]
    : cooling ? ["cooling", num(coolEnd - now), "Cooling down", `Still hot. Leave work alone until ${clock(Math.ceil(coolEnd / (5 * MIN)) * 5 * MIN)}`]
    : pct < 100 && o.realEnd != null ? ["charging", pct + "<i>%</i>", "Recharging", next || `Full ${when(o.full)}`]
    : ["full", "100<i>%</i>", "Fully charged", next || (blank ? "One strong burst, then real rest" : "A good time for power hours")];
  $("status").className = mode; $("gauge").firstElementChild.style.width = Math.round((a ? Math.min(1, run) : cooling ? (coolEnd - now) / (coolEnd - o.last.end) : o.level) * 100) + "%";
  orb.innerHTML = big; orb.classList.toggle("long", /i>.*<i/.test(big)); $("stTitle").textContent = title; $("stSub").textContent = sub;
  $("startBtn").textContent = S.active ? "Open the timer" : "Start power hours";
  const h = E.hourFloor(now);
  $("quick").innerHTML = favourites().map(k => { const on = S.recs.some(r => r.t === h && r.e === k[0] && r.n === k[1]); return `<button data-e="${esc(k[0])}" data-n="${esc(k[1])}" aria-pressed="${on}" aria-label="${esc(k[1])}, this hour" title="${esc(k[1])}">${ic(k[0])}</button>`; }).join("");
  $("rhythm").innerHTML = rhythmHTML(o);
}
function draw() { drawRoad(); drawPanel(); if (view === "cal") drawCal(); }

/* ---------- toast ---------- */
let toastTimer;
function toast(msg, before) {
  const t = $("toast"); t.firstElementChild.textContent = msg; undoTo = before || null; t.lastElementChild.hidden = !before; t.hidden = false;
  clearTimeout(toastTimer); toastTimer = setTimeout(() => t.hidden = true, 6000);
}
$("toast").lastElementChild.onclick = () => { if (undoTo) { S = clean(JSON.parse(undoTo)); save(); draw(); tick(); } $("toast").hidden = true; };

/* ---------- sheets ---------- */
const sheet = $("sheet"), body = $("sheetBody");
function open(title, html, cls = "") {
  sheet.className = cls;
  body.innerHTML = `<h2>${esc(title)}</h2><button class="x" data-close>Close</button>${html}`;
  body.querySelectorAll("[data-close]").forEach(b => b.onclick = () => sheet.close());
  if (!sheet.open) sheet.showModal(); sheet.scrollTop = 0;
}
sheet.addEventListener("click", e => { if (e.target === sheet) sheet.close(); });
const field = (label, id, val, type = "datetime-local") => `<label for="${id}">${label}<input id="${id}" type="${type}" value="${esc(val)}"></label>`;
const others = () => [...S.sessions, ...S.plans.filter(p => p.end > Date.now()), ...(S.active ? [{ id: "active", start: S.active.start, end: Math.max(Date.now(), S.active.start + S.cfg.target * H) }] : [])];
function advise(el, a) { el.className = "advice" + (!a.ok ? " bad" : a.warn ? " warn" : ""); el.textContent = a.text; }
const feelHTML = v => `<fieldset><legend>How sharp were you?</legend><div class="pick">${FEEL.map(f => `<label><input type="radio" name="feel" value="${f[0]}" ${f[0] === v ? "checked" : ""}><span><b>${f[1]}</b>${f[2]}</span></label>`).join("")}</div></fieldset>`;
const feelVal = () => +body.querySelector("[name=feel]:checked").value;

function startSheet() {
  if (S.active) return showFocus();
  const now = Date.now(), o = outlook(now), plan = S.plans.find(p => Math.abs(p.start - now) < 3 * H || (p.start < now && p.end > now));
  const parked = E.sorted(S.sessions).filter(s => s.park).pop();
  const since = S.notes.filter(n => o.realEnd && n.t >= o.realEnd).sort((a, b) => a.t - b.t);
  const low = o.level < 0.8 && o.realEnd;
  open("Start power hours", `${low ? `<p class="advice warn">You are ${Math.floor(o.level * 100)}% recharged. Waiting until ${when(o.full)} should give you a stronger session.</p>` : ""}
  ${parked ? `<div class="park"><p class="note">Where you left off</p>${esc(parked.park)}</div>` : ""}
  ${since.length ? `<div class="park"><p class="note">Notes you wrote while recovering</p>${since.map(n => `<p>${esc(n.text)}</p>`).join("")}</div>` : ""}
  <label for="focus1">The one important thing<input id="focus1" maxlength="120" value="${esc(plan ? plan.focus : "")}" placeholder="Write chapter two"></label>
  ${field("Started at", "from1", local(now))}<p class="advice bad" id="err1" role="alert" hidden></p>
  <button class="primary" id="go1">Start the timer</button>`);
  const opened = $("from1").value;
  $("go1").onclick = () => {
    const at = $("from1").value === opened ? Date.now() : parse($("from1").value), err = $("err1");
    const bad = !(at <= Date.now()) ? "Pick a start time that is not in the future." : Date.now() - at > 12 * H ? "That is over 12 hours ago. Tap that spot on the road to log it instead." : S.sessions.some(s => s.end > at) ? "You already have power hours after that time." : "";
    if (bad) { err.textContent = bad; err.hidden = false; return; }
    wakeSound();
    change(() => { S.active = { start: at, focus: $("focus1").value.trim(), park: "", nextCheck: 0, snooze: 0, fading: false }; if (plan) S.plans = S.plans.filter(p => p.id !== plan.id); });
    sheet.close(); showFocus();
  };
}
function finishSheet() {
  const a = S.active; if (!a) return;
  const now = Date.now(), late = now - a.start > (S.cfg.target + 1) * H;
  open("Well done. Now let it go.", `${late ? '<p class="advice warn">This ran long. If you stopped earlier, correct the end time.</p>' : ""}
  ${feelHTML(late ? 1 : a.fading ? 2 : 3)}
  <label for="park2">Park it: where do you pick up next time?<textarea id="park2" maxlength="1000" placeholder="One line is enough. It stays hidden until your next session.">${esc(a.park)}</textarea></label>
  ${field("Stopped at", "to2", local(now))}<p class="advice bad" id="err2" role="alert" hidden></p>
  <button class="primary" id="go2">Save and start recovering</button><button id="drop2" class="danger">Discard this session</button>`);
  const opened = $("to2").value;
  $("park2").oninput = e => { if (S.active) { S.active.park = e.target.value; save(); } };
  $("go2").onclick = () => {
    const end = $("to2").value === opened ? Date.now() : parse($("to2").value);
    if (!(end > a.start && end <= Date.now())) { $("err2").textContent = "The end must be after the start and not in the future."; $("err2").hidden = false; return; }
    const s = { id: uid(), start: a.start, end, wind: 0, quality: feelVal(), focus: a.focus, park: $("park2").value.trim() };
    change(() => { S.sessions.push(s); S.active = null; });
    $("focus").hidden = true; toNow(true); windSheet(s);
    toast(E.wellPaced(S.sessions, S.cfg).ids.has(s.id) ? `${dur(end - a.start)}, well paced. Forget work now.` : `${dur(end - a.start)} saved. Recover well.`); tick();
  };
  $("drop2").onclick = () => { change(() => S.active = null, "Session discarded."); sheet.close(); $("focus").hidden = true; tick(); };
}
function planSheet(p, preset) {
  const now = Date.now(), o = outlook(now), edit = !!p, missed = edit && p.end < now;
  const start = p ? p.start : preset || (o.ghost ? o.ghost.start : E.atHour(now, 1, 9)), len = p ? (p.end - p.start) / H : S.cfg.target;
  const lens = [...new Set([2, 3, 4, 5, S.cfg.target, Math.round(len * 4) / 4])].sort((a, b) => a - b);
  open(edit ? missed ? "Did this happen?" : "Planned power hours" : "Plan power hours", `${missed ? '<button id="did3">Yes, log it</button>' : ""}
  ${field("Starts", "from3", local(start))}
  <label for="len3">Length<select id="len3">${lens.map(l => `<option value="${l}" ${Math.abs(l - len) < .13 ? "selected" : ""}>${l} hours</option>`).join("")}</select></label>
  <label for="focus3">The one important thing<input id="focus3" maxlength="120" value="${esc(p ? p.focus : "")}" placeholder="Optional"></label>
  <p id="adv3" aria-live="polite"></p>
  <div class="acts"><button class="primary" id="go3">${edit ? "Save changes" : "Add to the road"}</button>${edit ? '<button id="del3" class="danger">Remove</button>' : ""}</div>`);
  const slot = () => { const s = parse($("from3").value); return { id: p ? p.id : uid(), start: s, end: s + $("len3").value * H, focus: $("focus3").value.trim() }; };
  const test = () => { const s = slot(), a = !(s.start > Date.now() - H) ? { ok: false, text: "Pick a time that is still ahead." } : E.checkSlot(s, others(), S.cfg); advise($("adv3"), a); return a.ok; };
  $("from3").oninput = $("len3").onchange = test; test();
  $("go3").onclick = () => { if (!test()) return; const s = slot(); change(() => { S.plans = S.plans.filter(x => x.id !== s.id); S.plans.push(s); }, `Planned ${when(s.start)}.`); sheet.close(); };
  if (edit) $("del3").onclick = () => { change(() => S.plans = S.plans.filter(x => x.id !== p.id), "Plan removed."); sheet.close(); };
  if (missed) $("did3").onclick = () => sessionSheet(null, p);
}
function sessionSheet(s, from) {
  const v = s || { start: from.start, end: Math.min(Date.now(), from.end), quality: 3, focus: from.focus || "", park: "" };
  open(s ? "Power hours" : "Log power hours", `<div class="row">${field("Started", "from4", local(v.start))}${field("Stopped", "to4", local(v.end))}</div>
  ${feelHTML(v.quality)}
  <label for="focus4">The one important thing<input id="focus4" maxlength="120" value="${esc(v.focus)}" placeholder="Optional"></label>
  <label for="park4">Parked for next time<textarea id="park4" maxlength="1000">${esc(v.park)}</textarea></label>
  <p id="adv4" aria-live="polite"></p>
  <div class="acts"><button class="primary" id="go4">Save</button>${s ? '<button id="del4" class="danger">Delete</button>' : ""}</div>`);
  const get = () => ({ wind: s ? s.wind : 0, id: s ? s.id : uid(), start: parse($("from4").value), end: parse($("to4").value), quality: feelVal(), focus: $("focus4").value.trim(), park: $("park4").value.trim() });
  const list = () => others().filter(x => !from || x.id !== from.id);
  const test = () => { const x = get(), a = x.end > Date.now() + MIN ? { ok: false, text: "This ends in the future. Plan it instead." } : x.end - x.start > 16 * H ? { ok: false, text: "That is over 16 hours. Check the dates." } : E.checkSlot(x, list(), S.cfg); advise($("adv4"), a.ok && !a.warn ? { ok: true, text: `${dur(x.end - x.start)} of power.` } : a); return a.ok; };
  $("from4").oninput = $("to4").oninput = test; test();
  $("go4").onclick = () => { if (!test()) return; const x = get(); change(() => { S.sessions = S.sessions.filter(y => y.id !== x.id); S.sessions.push(x); if (from) S.plans = S.plans.filter(p => p.id !== from.id); }, "Saved."); sheet.close(); };
  if (s) $("del4").onclick = () => { change(() => S.sessions = S.sessions.filter(y => y.id !== s.id), "Session deleted."); sheet.close(); };
}

/* recovery: pick an emoji, then tap or slide across the hours */
let brush = 0;
function recSheet(t = Date.now()) {
  const b = S.cfg.bend, now = Date.now(); let row = E.rowOf(t, b); row -= ((row % 2) + 2) % 2;
  if (brush >= kinds().length) brush = 0;
  const paint = () => {
    const a = E.rowStart(row, b), z = E.rowStart(row + 2, b), today = now >= a && now < z;
    open("Recovery", `<div class="pal" role="group" aria-label="Activity">${kinds().map((k, i) => `<button data-k="${i}" aria-pressed="${i === brush}">${ic(k[0], 20)}${esc(k[1])}</button>`).join("")}<button data-k="-1" aria-pressed="${brush === -1}">${ic("erase", 20)}Erase</button></div>
    <div class="daynav"><button id="prev5" aria-label="Day before">←</button><span>${today ? "Today, " : ""}${dayName(a)}</span><button id="next5" aria-label="Day after">→</button></div>
    <div class="grid" id="grid5"></div><p class="note">Tap an hour, or slide across several.</p>
    <details><summary>Add your own activity</summary><div class="row" style="margin-top:10px">${field("Name", "name5", "", "text")}${field("Symbol (optional)", "emo5", "", "text")}</div><button id="add5" style="margin-top:10px">Add activity</button></details>`);
    const cells = []; for (let h = a; h < z; h += H) cells.push(h);
    const grid = $("grid5"), busy = h => [...S.sessions, ...(S.active ? [{ start: S.active.start, end: now }] : [])].some(s => s.start <= h && s.end >= h + H);
    grid.innerHTML = cells.map(h => `<button data-h="${h}" class="${E.rowOf(h, b) % 2 ? "n" : ""} ${h === E.hourFloor(now) ? "cur" : ""} ${busy(h) ? "pw" : ""}"><b></b><span>${clock(h)}</span></button>`).join("");
    const fill = () => { for (const c of grid.children) { const h = +c.dataset.h, r = S.recs.filter(x => x.t === h), pw = c.classList.contains("pw"); c.firstElementChild.innerHTML = pw ? ic("power", 18) : r.map(x => ic(x.e, 18)).join(""); c.classList.toggle("has", !!r.length && !pw); c.setAttribute("aria-label", `${clock(h)}: ${pw ? "power hours" : r.map(x => x.n).join(", ") || "empty"}`); } };
    fill();
    let mode = null, last = null;
    const put = (c, first) => {
      if (!c || c === last || c.classList.contains("pw")) return; last = c;
      const h = +c.dataset.h, k = kinds()[brush], has = k && S.recs.some(r => r.t === h && r.e === k[0] && r.n === k[1]);
      if (first) mode = brush < 0 ? "erase" : has ? "remove" : "add";
      if (mode === "erase") S.recs = S.recs.filter(r => r.t !== h);
      else if (mode === "remove") S.recs = S.recs.filter(r => !(r.t === h && r.e === k[0] && r.n === k[1]));
      else if (!has) { const here = S.recs.filter(r => r.t === h); if (here.length > 1) S.recs.splice(S.recs.indexOf(here[1]), 1); S.recs.push({ t: h, e: k[0], n: k[1] }); }
      save(); fill();
    };
    grid.onpointerdown = e => { const c = e.target.closest("button"); if (!c || c.classList.contains("pw")) return; last = null; grid.setPointerCapture(e.pointerId); put(c, true); };
    grid.onpointermove = e => { if (!mode) return; const c = document.elementFromPoint(e.clientX, e.clientY); const to = c && c.closest("#grid5 button"), all = [...grid.children]; if (!to || to === last) return; let i = Math.max(0, all.indexOf(last)); const j = all.indexOf(to); while (i !== j) { i += Math.sign(j - i); put(all[i]); last = all[i]; } };
    grid.onpointerup = grid.onpointercancel = () => { if (mode) draw(); mode = null; };
    grid.onclick = e => { if (e.detail === 0) { const c = e.target.closest("button"); last = null; put(c, true); mode = null; draw(); } };
    body.querySelectorAll("[data-k]").forEach(x => x.onclick = () => { brush = +x.dataset.k; body.querySelectorAll("[data-k]").forEach(y => y.setAttribute("aria-pressed", y === x)); });
    $("prev5").onclick = () => { row -= 2; paint(); $("prev5").focus(); }; $("next5").onclick = () => { row += 2; paint(); $("next5").focus(); };
    $("add5").onclick = () => { const n = $("name5").value.trim(), e = $("emo5").value.trim() || [...n][0]?.toUpperCase(); if (!n) return $("name5").focus(); S.kinds.push([e.slice(0, 16), n.slice(0, 40)]); save(); brush = kinds().length - 1; paint(); drawPanel(); };
  };
  paint();
}
function spotSheet(t) {
  const now = Date.now(), ahead = t > now; t = E.snap(t);
  open(`${dayName(t)}, ${clock(t)}`, `<div class="acts"><button id="a6" class="primary">${ahead ? "Plan power hours" : "Log power hours"}</button><button id="b6">Add recovery</button><button id="c6">Add note</button></div>`);
  $("c6").onclick = () => noteSheet(null, t);
  $("a6").onclick = () => ahead ? planSheet(null, t) : sessionSheet(null, { start: t, end: t + S.cfg.target * H });
  $("b6").onclick = () => recSheet(t);
}
function settingsSheet() {
  const c = S.cfg, opt = (list, v, f) => list.map(x => `<option value="${x}" ${x === v ? "selected" : ""}>${f(x)}</option>`).join("");
  const lens = [...new Set([2, 2.5, 3, 3.5, 4, 4.5, 5, 6, c.target])].sort((a, b) => a - b);
  open("Settings", `<div class="row"><label for="bend7">Road turns at<select id="bend7">${opt([...Array(12).keys()], c.bend, h => `${h || 12} AM and PM`)}</select></label>
  <label for="tar7">Power length<select id="tar7">${opt(lens, c.target, h => h + " hours")}</select></label></div>
  <div class="row">${field("Least recovery (h)", "min7", c.gapMin, "number")}${field("Most recovery (h)", "max7", c.gapMax, "number")}</div>
  <label for="cool7">Cool-down after a full session<select id="cool7">${opt([...new Set([1, 1.5, 2, 2.5, 3, 4, c.cool])].sort((a, b) => a - b), c.cool, h => h + (h === 1 ? " hour" : " hours"))}</select></label>
  <label class="check" for="chime7"><input type="checkbox" id="chime7" ${c.chime ? "checked" : ""}>Soft chime when the timer asks something</label>
  <p class="advice bad" id="err7" role="alert" hidden></p><button class="primary" id="go7">Save settings</button>
  <details><summary>Backup and reset</summary><div style="display:grid;gap:10px;margin-top:10px"><p class="note">Your data stays in this browser on this device. Copy a backup now and then, or paste one here to restore it.</p>
  <label for="data7">Backup text<textarea id="data7" spellcheck="false">${esc(JSON.stringify(S))}</textarea></label>
  <div class="acts"><button id="copy7">Copy backup</button><button id="rest7">Restore from text</button><button id="wipe7" class="danger">Erase everything</button></div></div></details>`);
  $("min7").min = 8; $("min7").max = 72; $("max7").min = 8; $("max7").max = 76;
  const fail = m => { $("err7").textContent = m; $("err7").hidden = false; };
  $("go7").onclick = () => {
    const a = +$("min7").value, z = +$("max7").value;
    if (!(a >= 8 && a <= 72 && z >= a && z <= 76)) return fail("Recovery must be 8 to 76 hours, with the longest at least as long as the shortest.");
    change(() => S.cfg = { ...c, bend: +$("bend7").value, target: +$("tar7").value, gapMin: a, gapMax: z, cool: +$("cool7").value, chime: $("chime7").checked }, "Settings saved."); sheet.close(); tick();
  };
  $("copy7").onclick = async () => { const d = $("data7"); try { await navigator.clipboard.writeText(d.value); toast("Backup copied."); $("copy7").textContent = "Copied"; } catch { d.focus(); d.select(); $("copy7").textContent = "Now press copy"; } };
  $("rest7").onclick = () => { let n = null; try { n = clean(JSON.parse($("data7").value)); } catch {} if (!n) { $("rest7").textContent = "Not a backup"; return; } change(() => S = n, "Backup restored."); sheet.close(); tick(); };
  let sure = false; $("wipe7").onclick = e => { if (!sure) { sure = true; e.target.textContent = "Tap again to erase"; return; } change(() => S = { ...fresh(), cfg: S.cfg }, "Everything erased."); sheet.close(); $("focus").hidden = true; tick(); };
}

/* ---------- looks, and the sky itself ---------- */
function setLook(id) { S.cfg.look = id; save(); G = null; paintSky(); draw(); }
function lookSheet() {
  open("Choose a look", `<p class="note">Same app, five views of the same live sky.</p><div class="looks">${LOOKS.map(l => `<button data-look="${l.id}" aria-pressed="${l === look()}"><i></i><b>${l.name}</b><small>${l.say}</small></button>`).join("")}</div>`, "peek");
  body.querySelectorAll("[data-look]").forEach((b, i) => {
    b.onclick = () => { setLook(LOOKS[i].id); body.querySelectorAll("[data-look]").forEach(x => x.setAttribute("aria-pressed", x === b)); };
    if (scene) scene.thumb({ ...Live.moment(i).u, tex: LOOKS[i].tex, tex2: LOOKS[i].tex2 }, 360, 200).then(u => b.firstElementChild.style.backgroundImage = `url(${u})`);
  });
}
const SKIES = [["", "Live"], ["clear", "Clear"], ["partly", "Partly cloudy"], ["overcast", "Overcast"], ["rain", "Rain"], ["storm", "Storm"], ["snow", "Snow"], ["fog", "Fog"]];
function skyNow() {
  const s = Live.sunDay(Live.time()), w = Live.wx, live = Live.status === "live";
  $("skyNow").innerHTML = `<h3>${esc(Live.place.name)}</h3><p>${live ? `${w.temp == null ? "" : Math.round(w.temp) + "°, "}${esc(w.name.toLowerCase())}, wind ${Math.round(w.wind)} km/h` : Live.status === "loading" ? "Asking for the weather" : "Live weather cannot be reached from here"}</p><p>${s.rise ? `Sunrise ${clock(s.rise)}, sunset ${clock(s.set)}` : "The sun does not rise or set here today"}</p>
  <p class="note">${live ? `Checked at ${clock(Math.floor(Live.at / MIN) * MIN)}, again every 15 minutes.` : Live.status === "none" ? "The sun, moon and light are still real. You can set the weather yourself below." : ""}${Live.place.guess ? " This place is a guess from your time zone." : ""}</p>`;
}
function skySheet() {
  const t = new Date(Live.time());
  open("Sky and place", `<div id="skyNow" class="park"></div>
  <label for="city9">Your city<input id="city9" type="search" autocomplete="off" placeholder="Search for a city"></label><div class="list" id="found9"></div>
  <button id="here9">Use my location</button><p class="advice bad" id="err9" role="alert" hidden></p>
  <div class="lab">Preview another moment<input id="hour9" type="range" min="0" max="1439" step="5" value="${t.getHours() * 60 + t.getMinutes()}" aria-label="Time of day"></div>
  <div class="pal" role="group" aria-label="Weather">${SKIES.map(k => `<button data-w="${k[0]}" aria-pressed="${(Live.hand || "") === k[0]}">${k[1]}</button>`).join("")}</div>
  <button id="live9" class="primary">Back to live</button>
  <p class="note">Only a rough position, about 10 km wide, is sent to get the weather. Times use this device's clock. Weather data by <a href="https://open-meteo.com/" target="_blank" rel="noopener">Open-Meteo.com</a>.</p>`, "peek");
  skyNow(); const marks = () => { body.querySelectorAll("[data-w]").forEach(x => x.setAttribute("aria-pressed", x.dataset.w === (Live.hand || ""))); $("live9").hidden = Live.preview == null && !Live.hand; }; marks();
  $("hour9").oninput = e => { Live.preview = midnight(Date.now()) + e.target.value * MIN; paintSky(); marks(); };
  body.querySelectorAll("[data-w]").forEach(x => x.onclick = () => { Live.hand = x.dataset.w || null; paintSky(); marks(); });
  $("live9").onclick = () => { Live.preview = Live.hand = null; const d = new Date(); $("hour9").value = d.getHours() * 60 + d.getMinutes(); paintSky(); marks(); };
  let wait, turn9 = 0; $("city9").oninput = e => {
    clearTimeout(wait); const q = e.target.value.trim(), me = ++turn9; if (q.length < 2) { $("found9").innerHTML = ""; return; }
    wait = setTimeout(async () => { const f = await Live.search(q); if (me !== turn9 || !$("found9")) return; $("found9").innerHTML = f.map((c, i) => `<button data-i="${i}"><b>${esc(c.name)}</b><small>${esc(c.more || "")}</small></button>`).join("") || '<p class="note">No city found with that name.</p>'; $("found9").onclick = ev => { const b = ev.target.closest("[data-i]"); if (!b) return; Live.setPlace(f[b.dataset.i]); $("city9").value = ""; $("found9").innerHTML = ""; }; }, 350);
  };
  $("here9").onclick = () => {
    const no = () => { $("err9").textContent = "This page may not read your location. Search for your city instead."; $("err9").hidden = false; $("here9").textContent = "Use my location"; };
    if (!navigator.geolocation) return no(); $("err9").hidden = true; $("here9").textContent = "Finding you";
    navigator.geolocation.getCurrentPosition(p => { Live.setPlace({ name: "My location", lat: Math.round(p.coords.latitude * 10) / 10, lon: Math.round(p.coords.longitude * 10) / 10 }); $("here9").textContent = "Use my location"; }, no, { timeout: 10000, maximumAge: 36e5 });
  };
}

/* ---------- notes ---------- */
function noteSheet(n, t) {
  const at = n ? n.t : t || Date.now();
  open(n ? "Note" : "New note", `${!n ? '<p class="note">A work thought during recovery? Write it down and let it go. It waits for you at your next start.</p>' : ""}
  <label for="text8">Note<textarea id="text8" maxlength="2000" style="min-height:120px">${esc(n ? n.text : "")}</textarea></label>${field("When", "at8", local(at))}
  <p class="advice bad" id="err8" role="alert" hidden></p>
  <div class="acts"><button class="primary" id="go8">Save note</button>${n ? '<button id="del8" class="danger">Delete</button>' : ""}</div>
  ${S.notes.length && !n ? `<div class="lab">All notes${S.notes.length > 5 ? '<input id="find8" type="search" placeholder="Search notes" aria-label="Search notes">' : ""}<div class="list" id="list8"></div></div>` : ""}`);
  const opened = $("at8").value;
  $("go8").onclick = () => {
    const text = $("text8").value.trim(), when8 = $("at8").value === opened ? (n || t ? at : Date.now()) : parse($("at8").value);
    if (!text || !Number.isFinite(when8)) { $("err8").textContent = text ? "Pick a date and time." : "Write something first."; $("err8").hidden = false; return; }
    const x = { id: n ? n.id : uid(), t: when8, text }; change(() => { S.notes = S.notes.filter(y => y.id !== x.id); S.notes.push(x); }, "Note saved."); sheet.close();
  };
  if (n) $("del8").onclick = () => { change(() => S.notes = S.notes.filter(y => y.id !== n.id), "Note deleted."); sheet.close(); };
  if ($("list8")) {
    const show = q => { $("list8").innerHTML = [...S.notes].sort((a, b) => b.t - a.t).filter(x => x.text.toLowerCase().includes(q)).slice(0, 60).map(x => `<button data-id="${esc(x.id)}"><small>${esc(when(x.t))}</small>${esc(x.text.slice(0, 140))}</button>`).join("") || '<p class="note">No match.</p>'; };
    show(""); if ($("find8")) $("find8").oninput = e => show(e.target.value.toLowerCase());
    $("list8").onclick = e => { const b = e.target.closest("[data-id]"); if (b) noteSheet(S.notes.find(x => x.id === b.dataset.id)); };
  }
}

/* ---------- wind-down: four small steps that close the work day ---------- */
let breath;
function windSheet(s) {
  const steps = ["Breathe slowly for one minute", "Drink a glass of water", "Stretch, or walk for five minutes", "Put work out of sight"];
  open("Now cool down", `<p>You are hottest right after power hours. Four small steps help you switch off.</p>
  <div id="breath9"><i></i><span id="say9">Ready?</span></div><button id="go9">Start one minute of breathing</button>
  <div class="steps">${steps.map((t, i) => `<label class="check" for="s9${i}"><input type="checkbox" id="s9${i}">${t}</label>`).join("")}</div>
  <button class="primary" id="done9">Done, I am off</button>`);
  clearInterval(breath);
  $("go9").onclick = () => {
    clearInterval(breath); const t0 = Date.now(), box = $("breath9"); $("go9").hidden = true;
    const step = () => {
      const sec = (Date.now() - t0) / 1000, say = $("say9"); if (!say) return clearInterval(breath);
      if (sec >= 60) { clearInterval(breath); box.className = ""; say.textContent = "Good"; $("s90").checked = true; chime(); return; }
      const out = sec % 10 >= 4; box.className = out ? "out" : "in"; const w = out ? "Breathe out" : "Breathe in"; if (say.textContent !== w) say.textContent = w;
    };
    step(); breath = setInterval(step, 200);
  };
  $("done9").onclick = () => {
    const n = body.querySelectorAll(".steps input:checked").length; clearInterval(breath);
    S.sessions = S.sessions.map(x => x.id === s.id ? { ...x, wind: n } : x); save(); draw(); sheet.close(); if (n) toast("Work is closed. Enjoy your recovery.");
  };
}
sheet.addEventListener("close", () => clearInterval(breath));

/* ---------- weekly review ---------- */
function weekSheet(from = E.monday(Date.now())) {
  const w = E.week(S.sessions, S.cfg, from), was = E.week(S.sessions, S.cfg, E.atHour(from, -7, 0)), top = Math.max(S.cfg.target, ...w.days), here = E.monday(Date.now()) === from;
  const recs = S.recs.filter(r => r.t >= from && r.t < E.atHour(from, 7, 0)), count = {}; recs.forEach(r => count[r.e + "|" + r.n] = (count[r.e + "|" + r.n] || 0) + 1);
  const fav = Object.entries(count).sort((a, b) => b[1] - a[1]).slice(0, 5), help = E.helper(S.sessions, S.recs), h1 = v => Math.round(v * 10) / 10, late = w.count - w.stars;
  const say = !w.count ? "No power hours in this week yet." : !late ? "Every session was well paced. Keep exactly this rhythm." : w.gap != null && w.gap < S.cfg.gapMin ? `You averaged ${Math.round(w.gap)} h of recovery. Give yourself at least ${S.cfg.gapMin} h.` : `${late} of ${w.count} sessions ran long or started too soon. Stopping on time is the easiest win.`;
  open("Your week", `<div class="daynav"><button id="prevW" aria-label="Week before">←</button><span>${here ? "This week" : `${dayName(from)} to ${dayName(E.atHour(from, 6, 0))}`}</span><button id="nextW" aria-label="Week after" ${here ? "disabled" : ""}>→</button></div>
  <p class="say">${say}</p>
  <div class="bars" role="img" aria-label="Power hours per day: ${w.days.map((d, i) => "Mon Tue Wed Thu Fri Sat Sun".split(" ")[i] + " " + h1(d)).join(", ")}">${w.days.map((d, i) => `<div><b>${d ? h1(d) : ""}</b><i class="${d > S.cfg.target + .25 ? "over" : ""}" style="height:${d / top * 100}%"></i><span>${"MTWTFSS"[i]}</span></div>`).join("")}</div>
  <div class="facts"><dl><dt>Power hours</dt><dd>${h1(w.total)} h${was.count ? ` <small>last week ${h1(was.total)} h</small>` : ""}</dd><dt>Well paced</dt><dd>${w.stars} of ${w.count}</dd><dt>Sharp to the end</dt><dd>${w.sharp} of ${w.count}</dd>${w.gap != null ? `<dt>Average recovery</dt><dd>${Math.round(w.gap)} h</dd>` : ""}<dt>Wind-downs done</dt><dd>${w.wind} of ${w.count}</dd></dl></div>
  ${fav.length ? `<div class="favs"><h3>Recovery hours</h3>${fav.map(f => `<span>${ic(f[0].split("|")[0], 20)}${esc(f[0].slice(f[0].indexOf("|") + 1))} <b>${f[1]} h</b></span>`).join("")}</div>` : ""}
  ${help ? `<p class="advice">Your sessions after ${esc(help.name.toLowerCase())} were sharp ${help.sharp} of ${help.n} times. Worth repeating.</p>` : ""}
  ${G.big ? "" : rhythmHTML(outlook())}`);
  $("prevW").onclick = () => weekSheet(E.atHour(from, -7, 0)); $("nextW").onclick = () => weekSheet(E.atHour(from, 7, 0));
}

/* ---------- calendar ---------- */
let view = "road", month = null, picked = midnight(Date.now());
function setView(v) { view = v; document.body.classList.toggle("cal", v === "cal"); $("cal").hidden = v !== "cal"; $("calBtn").setAttribute("aria-pressed", v === "cal"); if (v === "cal") { picked = midnight(Date.now()); month = new Date(picked).setDate(1); } draw(); if (v === "road") toNow(); }
const dayOf = d => { const z = E.atHour(d, 1, 0), f = (l, k) => l.filter(x => x[k] >= d && x[k] < z).sort((a, b) => a[k] - b[k]); return { power: f(S.sessions, "start"), plans: f(S.plans.filter(p => p.end > Date.now()), "start"), recs: f(S.recs, "t"), notes: f(S.notes, "t") }; };
function drawCal() {
  const m = new Date(month), first = E.monday(month), today = midnight(Date.now()), ghost = outlook().ghost, stars = E.wellPaced(S.sessions, S.cfg).ids, h1 = v => Math.round(v * 10) / 10 + "h";
  const weeks = Math.ceil(((m.getDay() + 6) % 7 + new Date(m.getFullYear(), m.getMonth() + 1, 0).getDate()) / 7);
  $("calTitle").textContent = m.toLocaleDateString("en", { month: "long", year: "numeric" });
  $("calGrid").innerHTML = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"].map(d => `<span>${d}</span>`).join("") + Array.from({ length: weeks * 7 }, (_, i) => {
    const d = E.atHour(first, i, 0), x = dayOf(d), next = ghost && midnight(ghost.start) === d, em = [...new Set(x.recs.map(r => r.e))];
    const words = [x.power.length && "power hours", x.plans.length && "planned", next && "predicted", em.length && "recovery", x.notes.length && "note"].filter(Boolean).join(", ");
    return `<button data-d="${d}" class="${new Date(d).getMonth() !== m.getMonth() ? "out" : ""} ${d === today ? "today" : ""} ${x.power.length ? "hot" : x.recs.length ? "rest" : ""}" aria-pressed="${d === picked}" aria-label="${dayName(d)}${words ? ": " + words : ""}"><b>${new Date(d).getDate()}${x.power.some(s => stars.has(s.id)) ? "<u></u>" : ""}</b>${x.power.map(s => `<i>${h1(E.hours(s))}</i>`).join("")}${x.plans.map(s => `<i class="p">${h1(E.hours(s))}</i>`).join("")}${next ? '<i class="g">Next</i>' : ""}<em>${[...(x.notes.length ? ["note"] : []), ...em].slice(0, G && G.big ? 4 : 2).map(e => ic(e, 15)).join("")}</em></button>`;
  }).join("");
  const x = dayOf(picked), row = (k, id, e, t, sub) => `<button data-${k}="${esc(id)}">${ic(e, 20)}<b>${esc(t)}</b><small>${esc(sub)}</small></button>`;
  const recRuns = []; for (const r of x.recs) { const p = recRuns.find(q => q.e === r.e && q.n === r.n && q.end === r.t); if (p) p.end += H; else recRuns.push({ ...r, end: r.t + H }); }
  const items = [...x.power.map(s => [s.start, row("session", s.id, "power", s.focus || "Power hours", span(s.start, s.end))]), ...x.plans.map(s => [s.start, row("plan", s.id, "plan", s.focus || "Planned power hours", span(s.start, s.end))]), ...recRuns.map(r => [r.t, row("rec", r.t, r.e, r.n, span(r.t, r.end))]), ...x.notes.map(n => [n.t, row("note", n.id, "note", n.text.slice(0, 90), clock(n.t))]), ...(ghost && midnight(ghost.start) === picked ? [[ghost.start, row("ghost", 1, "ghost", "Predicted power hours", span(ghost.start, ghost.end))]] : [])].sort((a, b) => a[0] - b[0]);
  $("calDay").innerHTML = `<h2>${picked === today ? "Today, " : ""}${dayName(picked)}</h2><div class="list">${items.map(i => i[1]).join("") || '<p class="note">Nothing here yet.</p>'}</div><div class="acts"><button id="cPower">${picked < today ? "Log power" : "Plan power"}</button><button id="cRec">Recovery</button><button id="cNote">Note</button><button id="cRoad">See on road</button></div>`;
  const nine = E.atHour(picked, 0, 9);
  $("cPower").onclick = () => picked < today ? sessionSheet(null, { start: nine, end: nine + S.cfg.target * H }) : planSheet(null, ghost && midnight(ghost.start) === picked ? ghost.start : Math.max(nine, E.snap(Date.now() + H)));
  $("cRec").onclick = () => recSheet(picked + 12 * H); $("cNote").onclick = () => noteSheet(null, picked === today ? Date.now() : E.atHour(picked, 0, 12));
  $("cRoad").onclick = () => {
    const t = picked + 12 * H, now = Date.now(); extraDays = Math.max(extraDays, Math.ceil((now - t) / (24 * H)) - 13); setView("road");
    if (E.rowOf(t, G.b) < G.lo || E.rowOf(t, G.b) > G.hi) return toast("That day is not on the road yet. Plan something there first.");
    $("road").scrollTop = G.pt(t).y - G.hgt * .45;
  };
}
$("calGrid").onclick = e => { const b = e.target.closest("[data-d]"); if (!b) return; picked = +b.dataset.d; drawCal(); const n = $("calGrid").querySelector(`[data-d="${picked}"]`); if (n) n.focus({ preventScroll: true }); };
$("calDay").addEventListener("click", e => tapped(e.target));
const turn = n => { const d = new Date(month); month = new Date(d.getFullYear(), d.getMonth() + n, 1).getTime(); drawCal(); };
$("calPrev").onclick = () => turn(-1); $("calNext").onclick = () => turn(1);

/* ---------- timer ---------- */
let audio, asked = null;
function wakeSound() { try { audio = audio || new (window.AudioContext || window.webkitAudioContext)(); audio.resume(); } catch {} }
function chime() {
  if (navigator.vibrate) try { navigator.vibrate(200); } catch {}
  if (!S.cfg.chime || !audio) return;
  [523, 659, 784].forEach((f, i) => { const o = audio.createOscillator(), g = audio.createGain(), t = audio.currentTime + i * 0.22; o.frequency.value = f; o.connect(g); g.connect(audio.destination); g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(0.15, t + 0.03); g.gain.exponentialRampToValueAtTime(0.001, t + 0.9); o.start(t); o.stop(t + 1); });
}
function showFocus() { $("toast").hidden = true; $("focus").hidden = false; document.body.classList.add("focus"); tick(); $("finishBtn").focus(); }
function tick() {
  const a = S.active, now = Date.now();
  document.title = "Power Hours";
  if ($("lvTime").textContent !== clock(Math.floor(Live.time() / MIN) * MIN)) liveLine();
  document.body.classList.toggle("focus", !!a && !$("focus").hidden);
  if (!a) { $("focus").hidden = true; asked = null; return; }
  const s = Math.max(0, Math.floor((now - a.start) / 1000)), T = S.cfg.target, p2 = n => String(n).padStart(2, "0");
  $("clock").textContent = `${Math.floor(s / 3600)}:${p2(Math.floor(s / 60) % 60)}:${p2(s % 60)}`;
  document.title = `${Math.floor(s / 3600)}:${p2(Math.floor(s / 60) % 60)} Power Hours`;
  $("fName").textContent = a.focus || "Only this. Nothing else.";
  $("fSub").textContent = s < T * 3600 ? `Stop at ${clock(a.start + T * H)}` : `${dur(s * 1000 - T * H)} over. Recovery is waiting.`;
  $("fill").style.height = Math.min(100, s / (T * 36)) + "%";
  if ($("lines").dataset.t !== String(T)) { $("lines").dataset.t = T; $("lines").innerHTML = Array.from({ length: Math.ceil(T) - 1 }, (_, i) => `<i style="bottom:${(i + 1) / T * 100}%">${i + 1} h</i>`).join(""); }
  const q = E.prompt(a, S.cfg, now);
  if (q === asked) return;
  asked = q; const box = $("ask");
  if (!q) { box.innerHTML = ""; return; }
  box.innerHTML = q === "check" ? '<h2>Still sharp?</h2><div class="acts"><button data-a="sharp">Yes, sharp</button><button data-a="fade">I am fading</button></div>'
    : q === "fading" ? '<h2>Good moment to stop</h2><p>Quality is dropping. Rest now and the next session comes back stronger.</p><div class="acts"><button class="primary" data-a="end">Finish now</button><button data-a="more">15 more minutes</button></div>'
    : `<h2>That is ${T} hours. Stop here.</h2><p>This is the sweet spot. Going on costs you tomorrow.</p><div class="acts"><button class="primary" data-a="end">Finish now</button><button data-a="more">15 more minutes</button></div>`;
  $("focus").hidden = false; chime();
}
$("ask").onclick = e => {
  const a = S.active, k = e.target.dataset.a, now = Date.now(); if (!a || !k) return; wakeSound();
  if (k === "end") return finishSheet();
  if (k === "sharp") a.nextCheck = now + 30 * MIN;
  if (k === "fade") a.fading = true;
  if (k === "more") a.nextCheck = a.snooze = now + 15 * MIN;
  save(); tick();
};
$("finishBtn").onclick = finishSheet;
$("hideBtn").onclick = () => { $("focus").hidden = true; document.body.classList.remove("focus"); toNow(); };

/* ---------- example week ---------- */
function demo() {
  const now = Date.now(), s = fresh(), up = new Date(now).getHours() >= 14 ? 1 : 0; s.demo = true;
  const plan = [[9, 9, 4, 3, "Film edit, act one"], [8, 9.5, 3.75, 3, "Film edit, act two"], [7, 10, 5.5, 1, "Colour grade"], [5, 8.5, 4, 3, "Script rewrite"], [4, 9, 4, 3, "Script rewrite"], [3, 9.25, 3.5, 2, "Sound pass"], [2, 9, 4, 3, "Sound pass"], [1, 9, 4, 3, "Final export"]];
  for (const [d, h, len, q, f] of plan) { const a = E.atHour(now, up - d, h); s.sessions.push({ id: uid(), start: a, end: a + len * H, quality: q, focus: f, wind: d % 3 ? 3 : 0, park: d === 1 ? "Check the last 2 minutes of the export, then send it." : "" }); }
  const last = s.sessions[s.sessions.length - 1]; s.notes = [{ id: uid(), t: last.end + 1.5 * H, text: "Ask for the final logo file before the next export." }, { id: uid(), t: E.atHour(now, -4, 20), text: "Idea: open the film with the river shot." }].filter(n => n.t < now);
  const add = (d, h, i, n = 1) => { for (let j = 0; j < n; j++) { const t = E.atHour(now, -d, h) + j * H; if (t < now && !s.sessions.some(x => x.start < t + H && x.end > t)) s.recs.push({ t, e: KINDS[i][0], n: KINDS[i][1] }); } };
  for (let d = 9; d >= 0; d--) { add(d + 1, 23, 5, 7); if (d || up) { add(d, 14 + d % 2, [0, 1, 2][d % 3]); add(d, 17 + d % 2, [3, 2][d % 2]); add(d, 19, 4); add(d, 21, [6, 7, 9][d % 3]); } else add(0, 7, 2); }
  const p = E.atHour(now, 3, 9); s.plans.push({ id: uid(), start: p, end: p + 4 * H, focus: "New script" });
  s.cfg = S.cfg; return s;
}
$("demoBtn").onclick = () => { if (S.demo) change(() => S = { ...fresh(), cfg: S.cfg }, "Example cleared."); else change(() => S = demo()); toNow(); tick(); };

/* ---------- road touch, drag and keys ---------- */
const svg = $("svg"), tip = $("tip"); let drag = null, skipClick = false;
const place = e => { const r = svg.getBoundingClientRect(); return G.time((e.clientX - r.left) * G.W / r.width, (e.clientY - r.top) * G.h / r.height); };
svg.addEventListener("pointerdown", e => {
  skipClick = false; if (e.button !== 0) return;
  const g = e.target.closest("[data-plan],[data-session]"), grip = e.target.closest("[data-grip]"); if (!g) return;
  const logged = !!g.dataset.session, p = (logged ? S.sessions : S.plans).find(x => x.id === (g.dataset.session || g.dataset.plan));
  if (!p || (logged && !grip) || (!logged && p.end <= Date.now())) return; // logged blocks stretch but do not move
  const edge = grip ? grip.dataset.grip : null;
  drag = { p, g, edge, logged, x: e.clientX, y: e.clientY, off: place(e) - (edge === "end" ? p.end : p.start), on: false, to: p };
});
svg.addEventListener("pointermove", e => {
  if (!drag) return;
  if (!drag.on) {
    const dx = Math.abs(e.clientX - drag.x), dy = Math.abs(e.clientY - drag.y); if (Math.hypot(dx, dy) < 6) return;
    if (e.pointerType === "touch" && !drag.edge && dy > dx) { drag = null; return; } // an up or down swipe scrolls the road
    drag.on = true; svg.setPointerCapture(e.pointerId); drag.g.style.opacity = .3; }
  const t = place(e) - drag.off, p = drag.p;
  drag.to = drag.edge ? E.stretch(p, drag.edge, t, Date.now(), drag.logged) : { ...p, start: E.snap(t), end: E.snap(t) + p.end - p.start };
  const long = E.hours(drag.to) > S.cfg.target + .01, a = E.checkSlot(drag.to, others(), S.cfg);
  $("drag").innerHTML = block(drag.to, "drag", "", 'pointer-events="none"');
  tip.innerHTML = `<b>${dur(drag.to.end - drag.to.start)}</b> ${drag.edge ? "" : new Date(drag.to.start).toLocaleDateString("en", { weekday: "short" }) + " "}${span(drag.to.start, drag.to.end)}<br>${!a.ok || a.warn ? esc(a.text) : long ? `Past your ${S.cfg.target} h sweet spot` : "In your sweet spot"}`;
  tip.className = !a.ok ? "bad" : a.warn || long ? "warn" : ""; tip.hidden = false;
});
svg.addEventListener("pointerup", () => {
  const d = drag; drag = null; tip.hidden = true; if (!d || !d.on) return; skipClick = true; setTimeout(() => skipClick = false, 50);
  const a = !d.logged && d.to.start < Date.now() ? { ok: false, text: "That time has passed." } : E.checkSlot(d.to, others(), S.cfg);
  if (!a.ok || (d.to.start === d.p.start && d.to.end === d.p.end)) { draw(); if (!a.ok) toast(a.text); return; }
  const list = d.logged ? "sessions" : "plans", long = E.hours(d.to) > S.cfg.target + .01;
  change(() => S[list] = S[list].map(p => p.id === d.p.id ? d.to : p), (d.edge ? `Now ${dur(d.to.end - d.to.start)}, ${span(d.to.start, d.to.end)}.` : `Moved to ${when(d.to.start)}.`) + (a.warn ? " " + a.text : d.edge && long ? ` That is past your ${S.cfg.target} h sweet spot.` : ""));
});
svg.addEventListener("touchmove", e => { if (drag && e.cancelable) e.preventDefault(); }, { passive: false }); // keep the road still under a drag
svg.addEventListener("pointercancel", () => { tip.hidden = true; if (drag && drag.on) draw(); drag = null; });
function tapped(target) {
  const g = target.closest("[data-session],[data-plan],[data-ghost],[data-rec],[data-note],[data-active]"); if (!g) return false;
  const d = g.dataset;
  if (d.session) sessionSheet(S.sessions.find(s => s.id === d.session));
  else if (d.plan) planSheet(S.plans.find(s => s.id === d.plan));
  else if (d.ghost) planSheet(null, outlook().ghost.start);
  else if (d.note) noteSheet(S.notes.find(n => n.id === d.note));
  else if (d.rec) recSheet(+d.rec);
  else showFocus();
  return true;
}
svg.addEventListener("click", e => { if (skipClick) { skipClick = false; return; } if (!tapped(e.target)) spotSheet(place(e)); });
svg.addEventListener("keydown", e => { if ((e.key === "Enter" || e.key === " ") && tapped(e.target)) e.preventDefault(); });

$("startBtn").onclick = startSheet; $("planBtn").onclick = () => planSheet(); $("recBtn").onclick = () => recSheet(); $("settingsBtn").onclick = settingsSheet;
$("liveBtn").onclick = skySheet; $("lookBtn").onclick = lookSheet; $("weekBtn").onclick = () => weekSheet(); $("noteBtn").onclick = () => noteSheet(); $("calBtn").onclick = () => setView(view === "cal" ? "road" : "cal");
$("quick").onclick = e => {
  const b = e.target.closest("button"); if (!b) return; const { e: em, n } = b.dataset, h = E.hourFloor(Date.now()), on = b.getAttribute("aria-pressed") === "true";
  change(() => { S.recs = S.recs.filter(r => !(r.t === h && r.e === em && r.n === n)); if (!on) S.recs.push({ t: h, e: em, n }); }, on ? `${n} removed.` : `${n} added at ${clock(h)}.`);
};
$("older").onclick = () => { extraDays += 14; draw(); };
$("nowBtn").onclick = () => toNow(true);
$("road").addEventListener("scroll", () => { $("nowBtn").hidden = Math.abs($("road").scrollTop - nowTop()) < $("road").clientHeight * 0.6; }, { passive: true });
let seen = ""; const ro = new ResizeObserver(() => { const p = $("panel"), w = [$("road").clientWidth, $("road").clientHeight, p.offsetWidth].join(); document.body.style.setProperty("--hud", p.offsetHeight + "px"); if (w !== seen) { seen = w; draw(); paintSky(); } }); ro.observe($("road")); ro.observe($("panel"));
setInterval(tick, 1000); setInterval(() => { if (!drag) draw(); }, 30000);
document.addEventListener("visibilitychange", () => { if (!document.hidden) { tick(); if (!drag) draw(); } });
paintSky(); draw(); toNow(); tick(); if (S.active) showFocus();
setInterval(() => { if (!document.hidden) paintSky(); }, 15000); Live.refresh();
if ("serviceWorker" in navigator && window.top === window && /^(https:|http:\/\/(localhost|127\.))/.test(location.href)) navigator.serviceWorker.register("sw.js").catch(() => {});
}
