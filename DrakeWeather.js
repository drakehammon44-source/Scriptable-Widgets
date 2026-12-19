// DrakeWeather — Scriptable weather widget
// Free, no API key. Uses Open-Meteo + your live location.
// Fallback location: Joint Base Andrews if location is denied.
// In Scriptable: run once in-app first to grant Location permission,
// then add a Medium Scriptable widget and pick this script.

const FALLBACK = { latitude: 38.7965, longitude: -76.8721, name: "Joint Base Andrews" };
const REFRESH_MINUTES = 30;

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

// ---------- Weather codes (WMO) ----------
function condition(code, isDay) {
  const map = {
    0:  ["Clear", isDay ? "☀️" : "🌙"],
    1:  ["Mostly Clear", isDay ? "🌤️" : "🌙"],
    2:  ["Partly Cloudy", "⛅"],
    3:  ["Overcast", "☁️"],
    45: ["Fog", "🌫️"], 48: ["Icy Fog", "🌫️"],
    51: ["Light Drizzle", "🌦️"], 53: ["Drizzle", "🌦️"], 55: ["Drizzle", "🌦️"],
    56: ["Freezing Drizzle", "🌧️"], 57: ["Freezing Drizzle", "🌧️"],
    61: ["Light Rain", "🌧️"], 63: ["Rain", "🌧️"], 65: ["Heavy Rain", "🌧️"],
    66: ["Freezing Rain", "🌧️"], 67: ["Freezing Rain", "🌧️"],
    71: ["Light Snow", "🌨️"], 73: ["Snow", "🌨️"], 75: ["Heavy Snow", "❄️"],
    77: ["Snow Grains", "🌨️"],
    80: ["Light Showers", "🌦️"], 81: ["Showers", "🌧️"], 82: ["Violent Showers", "⛈️"],
    85: ["Snow Showers", "🌨️"], 86: ["Snow Showers", "🌨️"],
    95: ["Thunderstorm", "⛈️"], 96: ["T-Storm + Hail", "⛈️"], 99: ["T-Storm + Hail", "⛈️"],
  };
  return map[code] || ["—", "🌡️"];
}

function gradientFor(hour, code) {
  // Returns [top, bottom] hex colors based on time + condition
  if ([95, 96, 99].includes(code)) return ["#1f2937", "#111827"]; // storm
  if ([61, 63, 65, 80, 81, 82].includes(code)) return ["#334155", "#1e293b"]; // rain
  if ([71, 73, 75, 77, 85, 86].includes(code)) return ["#64748b", "#334155"]; // snow
  if (hour >= 5 && hour < 8)  return ["#f59e0b", "#7c2d12"]; // sunrise
  if (hour >= 8 && hour < 17) return ["#0ea5e9", "#0369a1"]; // day
  if (hour >= 17 && hour < 20) return ["#7c3aed", "#db2777"]; // sunset
  return ["#0f172a", "#1e3a5f"]; // night
}

function makeGradient(colors) {
  const g = new LinearGradient();
  g.locations = [0, 1];
  g.colors = [new Color(colors[0]), new Color(colors[1])];
  return g;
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
    `&current=temperature_2m,relative_humidity_2m,apparent_temperature,is_day,weather_code,wind_speed_10m,wind_direction_10m,pressure_msl` +
    `&hourly=temperature_2m,precipitation_probability,weather_code` +
    `&daily=temperature_2m_max,temperature_2m_min,sunrise,sunset,precipitation_probability_max` +
    `&temperature_unit=fahrenheit&wind_speed_unit=mph&precipitation_unit=inch&timezone=auto&forecast_days=2`;
  return await new Request(url).loadJSON();
}

// ---------- Widget ----------
async function createWidget() {
  const place = await getLocation();
  const data = await fetchWeather(place.latitude, place.longitude);
  const cur = data.current;
  const daily = data.daily;
  const isDay = cur.is_day === 1;
  const [label, icon] = condition(cur.weather_code, isDay);
  const hourNow = new Date().getHours();

  const w = new ListWidget();
  w.backgroundGradient = makeGradient(gradientFor(hourNow, cur.weather_code));
  w.setPadding(14, 16, 14, 16);
  w.refreshAfterDate = new Date(Date.now() + REFRESH_MINUTES * 60 * 1000);

  // Header: place + updated time
  const header = w.addStack();
  header.layoutHorizontally();
  const placeText = header.addText("📍 " + place.name);
  placeText.font = Font.semiboldSystemFont(12);
  placeText.textColor = Color.white();
  header.addSpacer();
  const updated = header.addText(fmtClock(new Date().toISOString()));
  updated.font = Font.systemFont(11);
  updated.textColor = new Color("#ffffff", 0.75);

  w.addSpacer(4);

  // Main row: big temp + condition
  const main = w.addStack();
  main.layoutHorizontally();
  main.centerAlignContent();

  const temp = main.addText(`${Math.round(cur.temperature_2m)}°`);
  temp.font = Font.systemFont(56);
  temp.textColor = Color.white();
  temp.minimumScaleFactor = 0.7;

  main.addSpacer(10);

  const condStack = main.addStack();
  condStack.layoutVertically();
  const condText = condStack.addText(`${icon} ${label}`);
  condText.font = Font.semiboldSystemFont(15);
  condText.textColor = Color.white();
  const feels = condStack.addText(
    `Feels ${Math.round(cur.apparent_temperature)}°  •  H:${Math.round(daily.temperature_2m_max[0])}°  L:${Math.round(daily.temperature_2m_min[0])}°`
  );
  feels.font = Font.systemFont(12);
  feels.textColor = new Color("#ffffff", 0.9);
  const rainToday = condStack.addText(
    `Rain chance today: ${daily.precipitation_probability_max[0] ?? 0}%`
  );
  rainToday.font = Font.systemFont(12);
  rainToday.textColor = new Color("#ffffff", 0.9);

  w.addSpacer(8);

  // Stats row
  const dirs = ["N","NE","E","SE","S","SW","W","NW"];
  const windDir = dirs[Math.round(cur.wind_direction_10m / 45) % 8];
  const stats = w.addText(
    `💨 ${Math.round(cur.wind_speed_10m)} mph ${windDir}   💧 ${cur.relative_humidity_2m}%   🌅 ${fmtClock(daily.sunrise[0])}   🌇 ${fmtClock(daily.sunset[0])}`
  );
  stats.font = Font.systemFont(11);
  stats.textColor = new Color("#ffffff", 0.92);

  w.addSpacer(10);

  // Hourly strip: next 6 hours
  const times = data.hourly.time;
  let startIdx = times.findIndex(t => new Date(t) >= new Date(cur.time));
  if (startIdx < 0) startIdx = 0;

  const hourly = w.addStack();
  hourly.layoutHorizontally();
  hourly.spacing = 8;

  for (let i = 0; i < 6; i++) {
    const idx = startIdx + i;
    if (idx >= times.length) break;
    const col = hourly.addStack();
    col.layoutVertically();
    col.centerAlignContent();

    const t = col.addText(i === 0 ? "Now" : fmtTime(times[idx]));
    t.font = Font.semiboldSystemFont(10);
    t.textColor = Color.white();
    t.centerAlignText();

    const [, hIcon] = condition(data.hourly.weather_code[idx], isDay);
    const ic = col.addText(hIcon);
    ic.font = Font.systemFont(14);
    ic.centerAlignText();

    const ht = col.addText(`${Math.round(data.hourly.temperature_2m[idx])}°`);
    ht.font = Font.boldSystemFont(12);
    ht.textColor = Color.white();
    ht.centerAlignText();

    const pop = data.hourly.precipitation_probability?.[idx] ?? 0;
    const rp = col.addText(pop >= 20 ? `${pop}%💧` : " ");
    rp.font = Font.systemFont(9);
    rp.textColor = new Color("#bfdbfe", 1);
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
