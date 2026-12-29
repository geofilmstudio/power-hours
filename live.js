/* Where you are, what the sun is doing and what the weather is, turned into colours for the sky. */
(function () {
const K = SkyData, MIN = 6e4, PLACE = "power-hours-place", WX = "power-hours-weather";
const CITIES = [["London", 51.5, -.1, "Europe/London"], ["Dublin", 53.3, -6.3, "Europe/Dublin"], ["Lisbon", 38.7, -9.1, "Europe/Lisbon"], ["Madrid", 40.4, -3.7, "Europe/Madrid"], ["Paris", 48.9, 2.4, "Europe/Paris"], ["Amsterdam", 52.4, 4.9, "Europe/Amsterdam"], ["Brussels", 50.9, 4.4, "Europe/Brussels"], ["Berlin", 52.5, 13.4, "Europe/Berlin"], ["Zurich", 47.4, 8.5, "Europe/Zurich"], ["Vienna", 48.2, 16.4, "Europe/Vienna"], ["Rome", 41.9, 12.5, "Europe/Rome"], ["Oslo", 59.9, 10.8, "Europe/Oslo"], ["Stockholm", 59.3, 18.1, "Europe/Stockholm"], ["Copenhagen", 55.7, 12.6, "Europe/Copenhagen"], ["Helsinki", 60.2, 24.9, "Europe/Helsinki"], ["Warsaw", 52.2, 21, "Europe/Warsaw"], ["Prague", 50.1, 14.4, "Europe/Prague"], ["Athens", 38, 23.7, "Europe/Athens"], ["Istanbul", 41, 29, "Europe/Istanbul"], ["Kyiv", 50.5, 30.5, "Europe/Kyiv"], ["Moscow", 55.8, 37.6, "Europe/Moscow"], ["Cairo", 30, 31.2, "Africa/Cairo"], ["Lagos", 6.5, 3.4, "Africa/Lagos"], ["Nairobi", -1.3, 36.8, "Africa/Nairobi"], ["Johannesburg", -26.2, 28, "Africa/Johannesburg"], ["Dubai", 25.2, 55.3, "Asia/Dubai"], ["Riyadh", 24.7, 46.7, "Asia/Riyadh"], ["Karachi", 24.9, 67, "Asia/Karachi"], ["Delhi", 28.6, 77.2, "Asia/Kolkata"], ["Kolkata", 22.6, 88.4, "Asia/Calcutta"], ["Mumbai", 19.1, 72.9], ["Bengaluru", 13, 77.6], ["Chennai", 13.1, 80.3], ["Hyderabad", 17.4, 78.5], ["Pune", 18.5, 73.9], ["Ahmedabad", 23, 72.6], ["Guwahati", 26.1, 91.7], ["Kathmandu", 27.7, 85.3, "Asia/Kathmandu"], ["Dhaka", 23.8, 90.4, "Asia/Dhaka"], ["Colombo", 6.9, 79.9, "Asia/Colombo"], ["Bangkok", 13.8, 100.5, "Asia/Bangkok"], ["Hanoi", 21, 105.9, "Asia/Ho_Chi_Minh"], ["Jakarta", -6.2, 106.8, "Asia/Jakarta"], ["Singapore", 1.4, 103.8, "Asia/Singapore"], ["Kuala Lumpur", 3.1, 101.7, "Asia/Kuala_Lumpur"], ["Manila", 14.6, 121, "Asia/Manila"], ["Hong Kong", 22.3, 114.2, "Asia/Hong_Kong"], ["Shanghai", 31.2, 121.5, "Asia/Shanghai"], ["Beijing", 39.9, 116.4], ["Taipei", 25, 121.6, "Asia/Taipei"], ["Seoul", 37.6, 127, "Asia/Seoul"], ["Tokyo", 35.7, 139.7, "Asia/Tokyo"], ["Perth", -32, 115.9, "Australia/Perth"], ["Sydney", -33.9, 151.2, "Australia/Sydney"], ["Melbourne", -37.8, 145, "Australia/Melbourne"], ["Auckland", -36.8, 174.8, "Pacific/Auckland"], ["Honolulu", 21.3, -157.9, "Pacific/Honolulu"], ["Vancouver", 49.3, -123.1, "America/Vancouver"], ["Los Angeles", 34.1, -118.2, "America/Los_Angeles"], ["San Francisco", 37.8, -122.4], ["Seattle", 47.6, -122.3], ["Denver", 39.7, -105, "America/Denver"], ["Chicago", 41.9, -87.6, "America/Chicago"], ["Austin", 30.3, -97.7], ["Toronto", 43.7, -79.4, "America/Toronto"], ["New York", 40.7, -74, "America/New_York"], ["Boston", 42.4, -71.1], ["Miami", 25.8, -80.2], ["Mexico City", 19.4, -99.1, "America/Mexico_City"], ["Bogota", 4.7, -74.1, "America/Bogota"], ["Lima", -12, -77, "America/Lima"], ["Santiago", -33.4, -70.7, "America/Santiago"], ["Buenos Aires", -34.6, -58.4, "America/Argentina/Buenos_Aires"], ["Sao Paulo", -23.6, -46.6, "America/Sao_Paulo"], ["Reykjavik", 64.1, -21.9, "Atlantic/Reykjavik"]].map(([name, lat, lon, tz]) => ({ name, lat, lon, tz }));
const get = k => { try { return JSON.parse(localStorage.getItem(k)); } catch { return null; } }, put = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch {} };
const ok = p => p && typeof p.name === "string" && Math.abs(p.lat) <= 90 && Math.abs(p.lon) <= 180;
function guess() { // a first guess from the clock's time zone, so nothing has to be asked
  let tz = ""; try { tz = Intl.DateTimeFormat().resolvedOptions().timeZone; } catch {}
  const c = CITIES.find(c => c.tz === tz); if (c) return { name: c.name, lat: c.lat, lon: c.lon, guess: true };
  const d = new Date(); return { name: (tz.split("/").pop() || "Your time zone").replace(/_/g, " "), lat: 30, lon: -new Date(d.getFullYear(), 0, 1).getTimezoneOffset() / 4, guess: true };
}
const saved = get(PLACE), L = window.Live = { place: ok(saved) ? { name: saved.name.slice(0, 60), lat: +saved.lat, lon: +saved.lon, guess: !!saved.guess } : guess(), status: "loading", wx: K.read(null), at: 0, preview: null, hand: null, frame: [.07, .93], CITIES, onchange: () => {} };
const old = get(WX); if (old && old.key === key() && Date.now() - old.at < 3 * 36e5) { L.wx = K.read(old.raw); L.at = old.at; L.status = "live"; }
function key() { return L.place.lat.toFixed(1) + "," + L.place.lon.toFixed(1); } // about 10 km: enough for weather, not an address
let busy = false;
L.refresh = async force => {
  if (busy || (!force && Date.now() - L.at < 14 * MIN)) return; busy = true; const k = key(), [lat, lon] = k.split(","), stop = new AbortController(), timer = setTimeout(() => stop.abort(), 9000);
  try {
    const r = await fetch(`https://api.open-meteo.com/v1/forecast?latitude=${lat}&longitude=${lon}&current=temperature_2m,precipitation,weather_code,cloud_cover,visibility,wind_speed_10m,wind_direction_10m`, { signal: stop.signal, referrerPolicy: "no-referrer" });
    const j = await r.json(); if (!r.ok || !j.current) throw 0;
    if (k === key()) { L.wx = K.read(j.current); L.at = Date.now(); L.status = "live"; put(WX, { key: k, at: L.at, raw: j.current }); }
  } catch { if (k === key() && Date.now() - L.at > 3 * 36e5) { L.status = "none"; L.wx = K.read(null); } }
  clearTimeout(timer); busy = false; if (k !== key()) return L.refresh(true); L.onchange();
};
L.setPlace = p => { L.place = { name: String(p.name).slice(0, 60), lat: +p.lat, lon: +p.lon }; put(PLACE, L.place); L.at = 0; L.status = "loading"; L.wx = K.read(null); L.onchange(); L.refresh(true); };
L.search = async q => {
  const here = CITIES.filter(c => c.name.toLowerCase().includes(q.toLowerCase())).slice(0, 4);
  try { const r = await fetch(`https://geocoding-api.open-meteo.com/v1/search?count=6&language=en&name=${encodeURIComponent(q)}`, { referrerPolicy: "no-referrer" }), j = await r.json(); const far = (j.results || []).map(x => ({ name: String(x.name), more: [x.admin1, x.country].filter(Boolean).join(", "), lat: +x.latitude, lon: +x.longitude })).filter(ok); return far.length ? far : here; } catch { return here; }
};
// Weather set by hand, for trying a sky or where the service cannot be reached.
const SETS = { clear: { weather_code: 0, cloud_cover: 6 }, partly: { weather_code: 2, cloud_cover: 48 }, overcast: { weather_code: 3, cloud_cover: 97 }, rain: { weather_code: 63, cloud_cover: 92, wind_speed_10m: 18 }, storm: { weather_code: 95, cloud_cover: 100, wind_speed_10m: 38 }, snow: { weather_code: 73, cloud_cover: 90 }, fog: { weather_code: 45, cloud_cover: 70, wind_speed_10m: 3 } };
L.weather = () => L.hand && SETS[L.hand] ? { ...K.read(SETS[L.hand]), temp: null } : L.wx;
L.time = () => L.preview == null ? Date.now() : L.preview;
L.sunDay = t => K.sunTimes(t, L.place.lat, L.place.lon);

/* ---- colour: blends in OKLab stay clean in the middle ---- */
const lab = h => { const [r, g, b] = [1, 3, 5].map(i => { const v = parseInt(h.slice(i, i + 2), 16) / 255; return v <= .04045 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4; }), l = Math.cbrt(.4122 * r + .5363 * g + .0515 * b), m = Math.cbrt(.2119 * r + .6807 * g + .1074 * b), s = Math.cbrt(.0883 * r + .2817 * g + .63 * b); return [.2105 * l + .7936 * m - .0041 * s, 1.978 * l - 2.4286 * m + .4506 * s, .0259 * l + .7828 * m - .8087 * s]; };
const rgb = ([l0, a, b]) => { const l = (l0 + .3963 * a + .2158 * b) ** 3, m = (l0 - .1056 * a - .0639 * b) ** 3, s = (l0 - .0895 * a - 1.2915 * b) ** 3; return [4.0767 * l - 3.3077 * m + .231 * s, -1.2685 * l + 2.6098 * m - .3413 * s, -.0042 * l - .7034 * m + 1.7076 * s].map(v => Math.min(1, Math.max(0, v <= .0031 ? 12.92 * v : 1.055 * Math.max(0, v) ** (1 / 2.4) - .055))); };
const mix = (a, b, f) => a.map((v, i) => v + (b[i] - v) * f);
L.ramp = stops => { const s = stops.map(([p, c]) => [p, lab(c)]); return f => { let i = 1; while (i < s.length - 1 && f > s[i][0]) i++; const [p, a] = s[i - 1], [q, b] = s[i]; return mix(a, b, Math.min(1, Math.max(0, (f - p) / (q - p)))); }; };
L.css = c => `rgb(${rgb(c).map(v => Math.round(v * 255)).join()})`;
// Sky colours by the sun's height above the horizon, in degrees.
const ZEN = L.ramp([[-18, "#050a16"], [-10, "#0b1631"], [-5, "#1c2d57"], [-1, "#38507f"], [4, "#44699a"], [12, "#2f6eac"], [35, "#2768ad"]]);
const HOR = L.ramp([[-18, "#0e1828"], [-10, "#25304d"], [-5, "#7a566c"], [-1.5, "#cd7a5e"], [2, "#eda672"], [7, "#edd0a5"], [14, "#b3d0e0"], [35, "#a3c9e0"]]);
const GLO = L.ramp([[-12, "#000000"], [-6, "#5a2430"], [-2, "#c8502c"], [2, "#e08040"], [8, "#7d6a48"], [25, "#3b3a30"]]);
const KEY = L.ramp([[-18, "#1a2236"], [-8, "#2a3450"], [-4, "#6a5a70"], [0, "#c89a84"], [5, "#f0d0aa"], [15, "#f8efe2"], [40, "#ffffff"]]);
const PAPER = L.ramp([[-9, "#14161f"], [-5.5, "#232433"], [-3.5, "#cdb1a8"], [-1, "#e8c4ab"], [3, "#f1dcc4"], [10, "#efece4"], [40, "#f3f1ea"]]);
const CHART = L.ramp([[-9, "#0b111d"], [-5.5, "#1a2338"], [-3.5, "#cba69a"], [-1, "#dfa98d"], [3, "#efd3b2"], [10, "#dfe6e7"], [40, "#e6ecec"]]);
const lum = c => { const [r, g, b] = rgb(c).map(v => v <= .04045 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4); return .2126 * r + .7152 * g + .0722 * b; };
const grey = (c, f, d) => [c[0] * (1 - d * f), c[1] * (1 - .78 * f), c[2] * (1 - .78 * f)];

// Everything the renderer and the interface need for one moment.
L.moment = look => {
  const t = L.time(), w = L.weather(), { lat, lon } = L.place, s = K.sun(t, lat, lon), ph = K.moonPhase(t), m = K.sun(t - ph * 864e5, lat, lon);
  const g = Math.max(0, (w.cloud - .25) / .75); let z = grey(ZEN(s.alt), g, .22 + .15 * w.rain), h = grey(HOR(s.alt), g, .14 + .16 * w.rain), key = grey(KEY(s.alt), g, .16 + .18 * w.rain), night = lum(mix(z, h, .5)) < .2;
  if (look === 4) { const to = night ? [.36, .455] : [.76, .88]; z = [night ? Math.min(z[0], to[0]) : Math.max(z[0], to[0]), z[1], z[2]]; h = [night ? Math.min(h[0], to[1]) : Math.max(h[0], to[1]), h[1], h[2]]; } // text must stay readable on any sky
  const at = p => { const mid = lat >= 0 ? 180 : 0, rel = ((p.az - mid + 540) % 360) - 180; const [l, r] = L.frame; return [Math.min(r - .02, Math.max(l + .02, (l + r) / 2 + rel / 230 * (r - l))), .36 + p.alt / 70 * .6]; };
  let P, ink; // the page colour of the drawn looks, and whether type on it is dark or light
  if (look === 2) P = grey(PAPER(s.alt), g * .8, .05); else if (look === 3) P = grey(CHART(s.alt), g * .8, .06); else P = mix(z, h, .5);
  const dark = look < 2 || (look === 4 ? night : lum(P) < .19); ink = lab(dark ? (look === 2 ? "#e9e4d8" : "#dfe8f0") : (look === 2 ? "#1b1a1c" : "#14202a"));
  const wind = [-Math.sin(w.dir * Math.PI / 180) * w.wind, -Math.cos(w.dir * Math.PI / 180) * w.wind];
  return { dark, paper: L.css(P), sun: s, wx: w, u: { look, sunP: at(s), moonP: at(m), wind, cloud: w.cloud, rain: w.rain, snow: w.snow, fog: w.fog, storm: w.storm, night: Math.min(1, Math.max(0, (-s.alt - 4) / 8)), ph, sunUp: Math.min(1, Math.max(0, (s.alt + 1.5) / 1.5)), Z: rgb(z), H: rgb(h), G: rgb(GLO(s.alt)), K: rgb(key), P: rgb(P), I: rgb(ink) } };
};
setInterval(() => L.refresh(), 5 * MIN); document.addEventListener("visibilitychange", () => { if (!document.hidden) L.refresh(); });
})();
