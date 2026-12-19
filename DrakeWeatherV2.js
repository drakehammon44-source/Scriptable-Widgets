// DrakeWeather V2 — Scriptable weather widget
// Fixes in V2: no clock (it can't tick), no emojis (they rendered as boxes),
// all icons are SF Symbols, glass stat cards for Wind / Humidity / Sunrise / Sunset.
// Free, no API key. Uses Open-Meteo + your live location.
// Fallback: Joint Base Andrews.
// Paste this OVER your existing DrakeWeather script so your widget settings stay the same.

const FALLBACK = { latitude: 38.7965, longitude: -76.8721, name: "Joint Base Andrews" };
const REFRESH_MINUTES = 30;
const WHITE = Color.white();
const FAINT = new Color("#ffffff", 0.82);
const CARD_BG = new Color("#ffffff", 0.16);

// ---------- Location ----------
async function getLocation() {
  try {
    Location.setAccuracyToThreeKilometers();
    const loc = await Location.current();
    let name = "Current Location";
    try {
      const places = await Location.reverseGeocode(loc.latitude, loc.longitude);
      if (places && places.length) {
        const p = places[0];
        name = p.locality || p.name || p.administrativeArea || name;
        if (p.administrativeArea && name !== p.administrativeArea) {
          name += ", " + p.administrativeArea;
        }
      }
    } catch (e) {}
    return { latitude: loc.latitude, longitude: loc.longitude, name };
  } catch (e) {
    return { ...FALLBACK };
  }
}

// ---------- SF Symbol mapping (no emojis anywhere) ----------
function symbolFor(code, isDay) {
  if (code === 0) return isDay ? "sun.max.fill" : "moon.stars.fill";
  if (code === 1) return isDay ? "sun.max.fill" : "moon.fill";
  if (code === 2) return isDay ? "cloud.sun.fill" : "cloud.moon.fill";
  if (code === 3) return "cloud.fill";
  if (code === 45 || code === 48) return "cloud.fog.fill";
  if ([51, 53, 55, 56, 57, 80].includes(code)) return "cloud.drizzle.fill";
  if ([61, 63, 81].includes(code)) return "cloud.rain.fill";
  if ([65, 82].includes(code)) return "cloud.heavyrain.fill";
  if ([66, 67].includes(code)) return "cloud.sleet.fill";
  if ([71, 73, 77, 85, 86].includes(code)) return "cloud.snow.fill";
  if (code === 75) return "snowflake";
  if ([95, 96, 99].includes(code)) return "cloud.bolt.rain.fill";
  return "thermometer.medium";
}

function labelFor(code) {
  const map = {
    0: "Clear", 1: "Mostly Clear", 2: "Partly Cloudy", 3: "Overcast",
    45: "Fog", 48: "Icy Fog",
    51: "Light Drizzle", 53: "Drizzle", 55: "Drizzle",
    56: "Freezing Drizzle", 57: "Freezing Drizzle",
    61: "Light Rain", 63: "Rain", 65: "Heavy Rain",
    66: "Freezing Rain", 67: "Freezing Rain",
    71: "Light Snow", 73: "Snow", 75: "Heavy Snow", 77: "Snow Grains",
    80: "Light Showers", 81: "Showers", 82: "Violent Showers",
    85: "Snow Showers", 86: "Snow Showers",
    95: "Thunderstorm", 96: "T-Storm, Hail", 99: "T-Storm, Hail",
  };
  return map[code] || "Weather";
}

function gradientFor(hour, code) {
  if ([95, 96, 99].includes(code)) return ["#312e81", "#111827"];
  if ([61, 63, 65, 66, 67, 80, 81, 82].includes(code)) return ["#1d4ed8", "#0f172a"];
  if ([71, 73, 75, 77, 85, 86].includes(code)) return ["#475569", "#1e293b"];
  if ([3, 45, 48].includes(code)) return ["#334155", "#0f172a"];
  if (hour >= 5 && hour < 8) return ["#f97316", "#7e22ce"];
  if (hour >= 8 && hour < 17) return ["#0284c7", "#0d9488"];
  if (hour >= 17 && hour < 20) return ["#db2777", "#4c1d95"];
  return ["#1e1b4b", "#020617"];
}

function addSymbol(stack, name, size, tint) {
  const sym = SFSymbol.named(name);
  if (!sym) return;
  sym.applyFont(Font.systemFont(size));
  const img = stack.addImage(sym.image);
  img.imageSize = new Size(size, size);
  img.tintColor = tint || WHITE;
  img.centerAlignImage();
}

function fmtTime(iso) {
  const d = new Date(iso);
  let h = d.getHours();
  const suffix = h >= 12 ? "PM" : "AM";
  h = h % 12 || 12;
  return `${h} ${suffix}`;
}

function fmtClock(iso) {
  const d = new Date(iso);
  let h = d.getHours();
  const m = String(d.getMinutes()).padStart(2, "0");
  const suffix = h >= 12 ? "PM" : "AM";
  h = h % 12 || 12;
  return `${h}:${m} ${suffix}`;
}

// ---------- Fetch ----------
async function fetchWeather(lat, lon) {
  const url =
    `https://api.open-meteo.com/v1/forecast?latitude=${lat}&longitude=${lon}` +
    `&current=temperature_2m,relative_humidity_2m,apparent_temperature,is_day,weather_code,wind_speed_10m,wind_direction_10m` +
    `&hourly=temperature_2m,precipitation_probability,weather_code,is_day` +
    `&daily=temperature_2m_max,temperature_2m_min,sunrise,sunset,precipitation_probability_max` +
    `&temperature_unit=fahrenheit&wind_speed_unit=mph&precipitation_unit=inch&timezone=auto&forecast_days=2`;
  return await new Request(url).loadJSON();
}

// ---------- Stat card ----------
function addStatCard(parent, symbol, title, value) {
  const card = parent.addStack();
  card.layoutVertically();
  card.backgroundColor = CARD_BG;
  card.cornerRadius = 10;
  card.setPadding(6, 8, 6, 8);
  card.size = new Size(74, 48);

  const top = card.addStack();
  top.layoutHorizontally();
  top.centerAlignContent();
  addSymbol(top, symbol, 11, FAINT);
  top.addSpacer(4);
  const t = top.addText(title);
  t.font = Font.semiboldSystemFont(9);
  t.textColor = FAINT;

  card.addSpacer(3);
  const v = card.addText(value);
  v.font = Font.boldSystemFont(13);
  v.textColor = WHITE;
  v.minimumScaleFactor = 0.75;
}

// ---------- Widget ----------
async function createWidget() {
  const place = await getLocation();
  const data = await fetchWeather(place.latitude, place.longitude);
  const cur = data.current;
  const daily = data.daily;
  const isDay = cur.is_day === 1;
  const hourNow = new Date().getHours();

  const w = new ListWidget();
  const grad = new LinearGradient();
  grad.locations = [0, 1];
  const gc = gradientFor(hourNow, cur.weather_code);
  grad.colors = [new Color(gc[0]), new Color(gc[1])];
  w.backgroundGradient = grad;
  w.setPadding(12, 14, 10, 14);
  w.refreshAfterDate = new Date(Date.now() + REFRESH_MINUTES * 60 * 1000);

  // Header: location only — no clock
  const header = w.addStack();
  header.layoutHorizontally();
  header.centerAlignContent();
  addSymbol(header, "location.fill", 11, FAINT);
  header.addSpacer(4);
  const placeText = header.addText(place.name);
  placeText.font = Font.semiboldSystemFont(12);
  placeText.textColor = WHITE;
  header.addSpacer();
  const rainPill = header.addText(`Rain ${daily.precipitation_probability_max[0] ?? 0}%`);
  rainPill.font = Font.semiboldSystemFont(11);
  rainPill.textColor = FAINT;

  w.addSpacer(2);

  // Main row: temp + condition on left, big symbol on right
  const main = w.addStack();
  main.layoutHorizontally();
  main.centerAlignContent();

  const temp = main.addText(`${Math.round(cur.temperature_2m)}°`);
  temp.font = Font.systemFont(52);
  temp.textColor = WHITE;
  temp.minimumScaleFactor = 0.7;

  main.addSpacer(10);

  const cond = main.addStack();
  cond.layoutVertically();
  const condLabel = cond.addText(labelFor(cur.weather_code));
  condLabel.font = Font.boldSystemFont(17);
  condLabel.textColor = WHITE;
  const feels = cond.addText(
    `Feels ${Math.round(cur.apparent_temperature)}°  •  H ${Math.round(daily.temperature_2m_max[0])}° / L ${Math.round(daily.temperature_2m_min[0])}°`
  );
  feels.font = Font.systemFont(11);
  feels.textColor = FAINT;
  feels.minimumScaleFactor = 0.8;

  main.addSpacer();
  addSymbol(main, symbolFor(cur.weather_code, isDay), 44, WHITE);

  w.addSpacer(8);

  // Glass stat cards: Wind / Humidity / Sunrise / Sunset (text + SF Symbols, no emojis)
  const dirs = ["N", "NE", "E", "SE", "S", "SW", "W", "NW"];
  const windDir = dirs[Math.round(cur.wind_direction_10m / 45) % 8];
  const stats = w.addStack();
  stats.layoutHorizontally();
  stats.spacing = 6;
  addStatCard(stats, "wind", "WIND", `${Math.round(cur.wind_speed_10m)} mph ${windDir}`);
  addStatCard(stats, "humidity.fill", "HUMIDITY", `${cur.relative_humidity_2m}%`);
  addStatCard(stats, "sunrise.fill", "SUNRISE", fmtClock(daily.sunrise[0]));
  addStatCard(stats, "sunset.fill", "SUNSET", fmtClock(daily.sunset[0]));

  w.addSpacer(9);

  // Divider
  const divider = w.addStack();
  divider.backgroundColor = new Color("#ffffff", 0.22);
  divider.size = new Size(0, 1);
  w.addSpacer(7);

  // Hourly strip: next 6 hours with SF Symbols
  const times = data.hourly.time;
  let startIdx = times.findIndex(t => new Date(t) >= new Date(cur.time));
  if (startIdx < 0) startIdx = 0;

  const hourly = w.addStack();
  hourly.layoutHorizontally();

  for (let i = 0; i < 6; i++) {
    const idx = startIdx + i;
    if (idx >= times.length) break;
    const col = hourly.addStack();
    col.layoutVertically();
    col.centerAlignContent();
    col.size = new Size(44, 0);

    const t = col.addText(i === 0 ? "Now" : fmtTime(times[idx]));
    t.font = Font.semiboldSystemFont(10);
    t.textColor = FAINT;
    t.centerAlignText();

    col.addSpacer(2);
    const hDay = (data.hourly.is_day?.[idx] ?? (isDay ? 1 : 0)) === 1;
    addSymbol(col, symbolFor(data.hourly.weather_code[idx], hDay), 16, WHITE);
    col.addSpacer(2);

    const ht = col.addText(`${Math.round(data.hourly.temperature_2m[idx])}°`);
    ht.font = Font.boldSystemFont(12);
    ht.textColor = WHITE;
    ht.centerAlignText();

    const pop = data.hourly.precipitation_probability?.[idx] ?? 0;
    const rp = col.addText(pop >= 20 ? `${pop}%` : "");
    rp.font = Font.systemFont(9);
    rp.textColor = new Color("#bae6fd", 1);
    rp.centerAlignText();

    if (i < 5) hourly.addSpacer();
  }

  return w;
}

const widget = await createWidget();
if (config.runsInWidget) {
  Script.setWidget(widget);
} else {
  widget.presentMedium();
}
Script.complete();
