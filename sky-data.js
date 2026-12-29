/* Real sun and weather rules: where the sun is, when it rises and sets, what the weather means. No page code. */
(function (root, make) {
  if (typeof module === "object" && module.exports) module.exports = make();
  else root.SkyData = make();
})(typeof self !== "undefined" ? self : this, function () {
  const R = Math.PI / 180, DAY = 864e5, J0 = 2451545;
  const days = t => t / DAY + 2440587.5 - J0;
  // Sun position, accurate to a small fraction of a degree. Azimuth: 0 north, 90 east.
  const sun = (t, lat, lon) => {
    const d = days(t), g = R * (357.529 + 0.98560028 * d), q = 280.459 + 0.98564736 * d;
    const L = R * (q + 1.915 * Math.sin(g) + 0.02 * Math.sin(2 * g)), e = R * (23.439 - 0.00000036 * d);
    const ra = Math.atan2(Math.cos(e) * Math.sin(L), Math.cos(L)), dec = Math.asin(Math.sin(e) * Math.sin(L));
    const ha = R * (((280.46061837 + 360.98564736629 * d + lon) % 360) + 360) - ra;
    const alt = Math.asin(Math.sin(R * lat) * Math.sin(dec) + Math.cos(R * lat) * Math.cos(dec) * Math.cos(ha));
    const az = Math.atan2(-Math.sin(ha), Math.tan(dec) * Math.cos(R * lat) - Math.sin(R * lat) * Math.cos(ha));
    return { alt: alt / R, az: (az / R + 360) % 360 };
  };
  // Sunrise and sunset around the solar noon nearest to t. Null where the sun does not cross the horizon.
  const sunTimes = (t, lat, lon) => {
    let noon = Math.round((t + lon / 360 * DAY) / DAY - 0.5) * DAY + DAY / 2 - lon / 360 * DAY;
    for (let i = 0, best = -99, c = noon; i <= 60; i++) { const x = c + (i - 30) * 6e4, a = sun(x, lat, lon).alt; if (a > best) { best = a; noon = x; } }
    const edge = dir => {
      let a = noon, b = noon + dir * DAY / 2; const f = x => sun(x, lat, lon).alt + 0.833;
      if (f(a) < 0 || f(b) > 0) return null;
      for (let i = 0; i < 30; i++) { const m = (a + b) / 2; if (f(m) > 0) a = m; else b = m; }
      return Math.round(a / 6e4) * 6e4;
    };
    return { rise: edge(-1), set: edge(1), noon };
  };
  // 0 new, 0.5 full, 1 new again.
  const moonPhase = t => ((((t - Date.UTC(2000, 0, 6, 18, 14)) / DAY) / 29.530588853) % 1 + 1) % 1;

  // World Meteorological Organization weather codes, as Open-Meteo reports them.
  const NAMES = { 0: "Clear", 1: "Mostly clear", 2: "Partly cloudy", 3: "Overcast", 45: "Fog", 48: "Freezing fog", 51: "Light drizzle", 53: "Drizzle", 55: "Heavy drizzle", 56: "Freezing drizzle", 57: "Freezing drizzle", 61: "Light rain", 63: "Rain", 65: "Heavy rain", 66: "Freezing rain", 67: "Freezing rain", 71: "Light snow", 73: "Snow", 75: "Heavy snow", 77: "Snow grains", 80: "Light showers", 81: "Showers", 82: "Heavy showers", 85: "Snow showers", 86: "Heavy snow showers", 95: "Thunderstorm", 96: "Thunderstorm, hail", 99: "Thunderstorm, hail" };
  const c01 = v => Math.min(1, Math.max(0, v));
  const fin = (v, d) => typeof v === "number" && Number.isFinite(v) ? v : d;
  const read = c => { // turns a report into the few numbers the sky is drawn from
    c = c || {}; const code = fin(c.weather_code, 1), mm = fin(c.precipitation, 0);
    const snowy = (code >= 71 && code <= 77) || code === 85 || code === 86, wet = !snowy && code >= 51;
    const base = { 51: .2, 53: .3, 55: .42, 56: .3, 57: .4, 61: .35, 63: .6, 65: .95, 66: .45, 67: .7, 71: .35, 73: .6, 75: 1, 77: .4, 80: .4, 81: .65, 82: 1, 85: .5, 86: .9, 95: .8, 96: .9, 99: 1 }[code] || 0;
    const fall = c01(Math.max(base, base ? mm / 4 : 0));
    return { code, name: NAMES[code] || "Clear", cloud: c01(Math.max(fin(c.cloud_cover, code === 3 ? 95 : code * 25) / 100, base ? .75 : 0)), rain: wet ? fall : 0, snow: snowy ? fall : 0, fog: code === 45 || code === 48 ? .85 : c01((6000 - fin(c.visibility, 20000)) / 9000), storm: code >= 95 ? 1 : 0, wind: Math.max(0, fin(c.wind_speed_10m, 8)), dir: fin(c.wind_direction_10m, 250), temp: fin(c.temperature_2m, null) };
  };
  return { sun, sunTimes, moonPhase, read };
});
