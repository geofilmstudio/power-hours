/* Power Hours engine: time on the road, recovery and prediction. No page code here. */
(function (root, make) {
  if (typeof module === "object" && module.exports) module.exports = make();
  else root.Engine = make();
})(typeof self !== "undefined" ? self : this, function () {
  const H = 3600e3;
  const DEFAULTS = { bend: 5, target: 4, gapMin: 20, gapMax: 36, cool: 2, look: "valley", chime: true };
  const START_GAP = 24;       // recovery hours assumed until the app has learned yours
  const LEARN_GAPS = 5;       // recoveries needed (six sessions) before your own rhythm is used
  const WEIGHT = { 3: 3, 2: 2, 1: 0.5 }; // a sharp session says more about good timing than a tired one

  /* ---- the road: every row is half a day, turning at the bend hour ---- */
  // Even rows run from the morning bend to the evening one, odd rows run overnight.
  const rowStart = (k, bend) => {
    const day = Math.floor(k / 2);
    return new Date(2000, 0, 1 + day, bend + (k - day * 2) * 12).getTime();
  };
  const rowOf = (t, bend) => {
    let k = Math.floor((t - rowStart(0, bend)) / (12 * H));
    while (rowStart(k, bend) > t) k--;
    while (rowStart(k + 1, bend) <= t) k++;
    return k;
  };
  const locate = (t, bend) => {
    const row = rowOf(t, bend), a = rowStart(row, bend), b = rowStart(row + 1, bend);
    return { row, frac: (t - a) / (b - a) };
  };
  const timeAt = (row, frac, bend) => {
    const a = rowStart(row, bend), b = rowStart(row + 1, bend);
    return a + Math.min(1, Math.max(0, frac)) * (b - a);
  };
  const snap = (t, min = 15) => Math.round(t / (min * 60e3)) * min * 60e3;
  const hourFloor = t => { const d = new Date(t); d.setMinutes(0, 0, 0); return d.getTime(); };

  /* ---- sessions ---- */
  const sorted = list => [...list].sort((a, b) => a.start - b.start);
  const hours = s => (s.end - s.start) / H;

  // One entry per real recovery: the time from one session's end to the next one's start.
  const recoveries = sessions => {
    const s = sorted(sessions), out = [];
    for (let i = 1; i < s.length; i++) {
      const gap = (s[i].start - s[i - 1].end) / H;
      // Under 6 h is one session split in two; over 96 h is a holiday, not a recovery.
      if (gap >= 6 && gap <= 96) out.push({ gap, quality: s[i].quality || 2 });
    }
    return out;
  };

  // A well-paced session stopped on time and came after enough recovery.
  const wellPaced = (sessions, cfg) => {
    const s = sorted(sessions), ids = new Set();
    s.forEach((x, i) => {
      const rested = i === 0 || (x.start - s[i - 1].end) / H >= cfg.gapMin;
      if (hours(x) >= 0.5 && hours(x) <= cfg.target + 0.25 && rested) ids.add(x.id);
    });
    let run = 0;
    for (let i = s.length - 1; i >= 0 && ids.has(s[i].id); i--) run++;
    return { ids, total: ids.size, run };
  };

  const clamp = (v, a, b) => Math.min(b, Math.max(a, v));

  // What the app has learned: how long you recover, and when in the day you do best.
  const rhythm = (sessions, cfg) => {
    const recent = recoveries(sessions).slice(-20), learned = recent.length >= LEARN_GAPS;
    if (!learned) return { learned, count: recent.length, need: LEARN_GAPS, gap: clamp(START_GAP, cfg.gapMin, cfg.gapMax), bestHour: null };
    // Weighted median: one skipped day must not stretch every later prediction.
    const w = recent.map((r, i) => ({ gap: r.gap, k: WEIGHT[r.quality] * Math.pow(0.9, recent.length - 1 - i) })).sort((a, b) => a.gap - b.gap);
    let left = w.reduce((a, r) => a + r.k, 0) / 2, typical = w[0].gap;
    for (const r of w) { typical = r.gap; left -= r.k; if (left <= 0) break; }
    // Hours sit on a circle, so 11 PM and 1 AM average to midnight, not noon.
    let x = 0, y = 0;
    sorted(sessions).slice(-20).forEach(s => {
      const d = new Date(s.start), a = (d.getHours() + d.getMinutes() / 60) / 24 * 2 * Math.PI, k = WEIGHT[s.quality || 2];
      x += k * Math.cos(a); y += k * Math.sin(a);
    });
    const bestHour = (Math.round(((Math.atan2(y, x) / (2 * Math.PI) * 24) + 24) * 4) / 4) % 24; // to the quarter hour
    return { learned, count: recent.length, need: LEARN_GAPS, gap: clamp(typical, cfg.gapMin, cfg.gapMax), bestHour };
  };

  // Cool-down: the hot first part of recovery. A full session takes cfg.cool hours,
  // a shorter one less, and a session that was pushed too far takes longer.
  const coolHours = (s, cfg) => clamp(cfg.cool * hours(s) / cfg.target * ({ 3: 1, 2: 1.25, 1: 1.5 }[s.quality] || 1), 0.25, 12);

  // Energy at any moment after a session: heat runs 1 to 0, then charge runs 0 to 1.
  const energyAt = (t, last, cfg, gap) => {
    if (!last || t < last.end) return { heat: 0, charge: 1 };
    const c = coolHours(last, cfg) * H, d = t - last.end;
    if (d < c) return { heat: 1 - d / c, charge: 0 };
    return { heat: 0, charge: clamp((d - c) / Math.max(H, gap * H - c), 0, 1) };
  };

  const isQuiet = (h, bend) => h >= 21 || h < bend;
  const atHour = (t, dayOffset, h) => {
    const d = new Date(t);
    return new Date(d.getFullYear(), d.getMonth(), d.getDate() + dayOffset, Math.floor(h), Math.round((h % 1) * 60)).getTime();
  };

  // The next session after a given end. `now` stops it from ever suggesting the past.
  const predict = (sessions, cfg, lastEnd, now) => {
    if (lastEnd == null) return null;
    const r = rhythm(sessions, cfg), ready = lastEnd + r.gap * H;
    let start = Math.max(ready, now || 0);
    if (r.learned) {
      // Move to your best time of day when it is close to the moment you are recharged.
      const near = [-1, 0, 1].map(d => atHour(start, d, r.bestHour))
        .filter(t => t >= start - 2 * H && t <= start + 6 * H && t >= lastEnd + cfg.gapMin * H && t >= (now || 0));
      if (near.length) start = near.sort((a, b) => Math.abs(a - start) - Math.abs(b - start))[0];
    }
    const h = new Date(start).getHours();
    const nightOwl = r.learned && isQuiet(r.bestHour, cfg.bend);
    if (isQuiet(h, cfg.bend) && !nightOwl) start = atHour(start, h >= 21 ? 1 : 0, r.learned ? r.bestHour : cfg.bend + 1);
    const q = 15 * 60e3;
    start = Math.ceil(start / q) * q;
    return { start, end: start + cfg.target * H, ready, ...r };
  };

  const battery = (lastEnd, gap, now) => lastEnd == null ? 1 : clamp((now - lastEnd) / (gap * H), 0, 1);

  // Is this slot fine? Overlap is refused; too little recovery is only a warning.
  const checkSlot = (slot, others, cfg) => {
    const list = sorted(others.filter(o => o.id !== slot.id));
    if (!(slot.end > slot.start)) return { ok: false, text: "The end must be after the start." };
    if (list.some(o => o.start < slot.end && o.end > slot.start)) return { ok: false, text: "This overlaps another power block." };
    const prev = list.filter(o => o.end <= slot.start).pop(), next = list.find(o => o.start >= slot.end);
    const before = prev && (slot.start - prev.end) / H, after = next && (next.start - slot.end) / H;
    if (before != null && before < cfg.gapMin) return { ok: true, warn: true, text: `Only ${Math.round(before)} h of recovery before this. You usually need at least ${cfg.gapMin} h.` };
    if (after != null && after < cfg.gapMin) return { ok: true, warn: true, text: `This leaves only ${Math.round(after)} h of recovery before your next block.` };
    return { ok: true, text: before != null ? `${Math.round(before)} h of recovery before this. Good spacing.` : "Good spacing." };
  };

  // Stretching a block by one end: quarter-hour steps, 30 min to 12 h, never through "now".
  const stretch = (slot, edge, t, now, logged) => {
    const q = 15 * 60e3, up = v => Math.ceil(v / q) * q; t = snap(t);
    if (edge === "start") return { ...slot, start: clamp(t, Math.max(slot.end - 12 * H, logged ? 0 : up(now)), slot.end - H / 2) };
    return { ...slot, end: clamp(t, slot.start + H / 2, Math.min(slot.start + 12 * H, logged ? Math.max(now, slot.start + H / 2) : Infinity)) };
  };

  /* ---- looking back ---- */
  const monday = t => { const d = new Date(t); return new Date(d.getFullYear(), d.getMonth(), d.getDate() - (d.getDay() + 6) % 7).getTime(); };
  const week = (sessions, cfg, from) => {
    const day = i => atHour(from, i, 0), all = sorted(sessions), stars = wellPaced(sessions, cfg).ids;
    const inside = all.filter(s => s.start >= from && s.start < day(7)), gaps = [];
    all.forEach((s, i) => { if (i && inside.includes(s)) { const g = (s.start - all[i - 1].end) / H; if (g >= 6 && g <= 96) gaps.push(g); } });
    return {
      days: Array.from({ length: 7 }, (_, i) => inside.filter(s => s.start >= day(i) && s.start < day(i + 1)).reduce((a, s) => a + hours(s), 0)),
      total: inside.reduce((a, s) => a + hours(s), 0), count: inside.length, stars: inside.filter(s => stars.has(s.id)).length,
      sharp: inside.filter(s => s.quality === 3).length, wind: inside.filter(s => s.wind > 0).length,
      gap: gaps.length ? gaps.reduce((a, b) => a + b, 0) / gaps.length : null
    };
  };
  // Which activity most often came before a sharp session? Needs three sessions to say anything.
  const helper = (sessions, recs) => {
    const s = sorted(sessions), seen = {};
    for (let i = 1; i < s.length; i++) {
      const names = new Set(recs.filter(r => r.t >= s[i - 1].end - H && r.t < s[i].start).map(r => r.e + "|" + r.n));
      names.forEach(n => { const x = seen[n] = seen[n] || { n: 0, sharp: 0 }; x.n++; if (s[i].quality === 3) x.sharp++; });
    }
    const every = s.length - 1, base = every > 0 ? s.slice(1).filter(x => x.quality === 3).length / every : 0;
    const best = Object.entries(seen).filter(([, x]) => x.n >= 3 && x.n < every && x.sharp / x.n > base).sort((a, b) => b[1].sharp / b[1].n - a[1].sharp / a[1].n || b[1].n - a[1].n)[0];
    return best ? { e: best[0].split("|")[0], name: best[0].split("|")[1], ...best[1] } : null;
  };

  // What the timer should be asking right now.
  const prompt = (active, cfg, now) => {
    const done = active.start + cfg.target * H;
    const next = active.nextCheck || active.start + (cfg.target - 1) * H;
    if (now >= done) return now >= Math.max(done, active.snooze || 0) ? "stop" : null;
    if (now >= next) return active.fading ? "fading" : "check";
    return null;
  };

  return { H, DEFAULTS, LEARN_GAPS, rowStart, rowOf, locate, timeAt, snap, hourFloor, sorted, hours, recoveries, wellPaced, rhythm, predict, battery, coolHours, energyAt, checkSlot, stretch, monday, week, helper, prompt, atHour };
});
