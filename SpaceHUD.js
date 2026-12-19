// SpaceHUD — Scriptable widget (Medium)
// The nerdy one: live ISS tracking + NOAA space weather, relative to YOU.
//  • ISS position/altitude/velocity/visibility from wheretheiss.at (free, no key)
//  • Distance + bearing of the ISS from your live location, and whether it's
//    inside its own ground footprint of you (i.e. above your horizon)
//  • Planetary K-index (geomagnetic activity, 0-9) + G-scale storm label
//  • Solar wind speed + proton density from NOAA SWPC's DSCOVR feed (free, no key)
// Refresh request: 10 min (the ISS moves ~4.6 miles per second, so tap to refresh).

const WHITE = Color.white();
const FAINT = new Color("#ffffff", 0.8);
const ACCENT = new Color("#22d3ee", 1);
const CARD_BG = new Color("#ffffff", 0.12);

function distMiles(lat1, lon1, lat2, lon2) {
  const R = 3958.8, rad = Math.PI / 180;
  const dLat = (lat2 - lat1) * rad, dLon = (lon2 - lon1) * rad;
  const a = Math.sin(dLat / 2) ** 2 + Math.cos(lat1 * rad) * Math.cos(lat2 * rad) * Math.sin(dLon / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(a));
}
function bearingTo(lat1, lon1, lat2, lon2) {
  const rad = Math.PI / 180;
  const y = Math.sin((lon2 - lon1) * rad) * Math.cos(lat2 * rad);
  const x = Math.cos(lat1 * rad) * Math.sin(lat2 * rad) - Math.sin(lat1 * rad) * Math.cos(lat2 * rad) * Math.cos((lon2 - lon1) * rad);
  const brg = (Math.atan2(y, x) / rad + 360) % 360;
  const dirs = ["N", "NE", "E", "SE", "S", "SW", "W", "NW"];
  return { deg: Math.round(brg), dir: dirs[Math.round(brg / 45) % 8] };
}
function kpLabel(kp) {
  if (kp == null) return "—";
  if (kp < 4) return "Quiet";
  if (kp < 5) return "Unsettled";
  return `G${Math.min(5, Math.floor(kp) - 4)} STORM`;
}
function kpColor(kp) {
  if (kp == null) return WHITE;
  if (kp < 4) return new Color("#4ade80", 1);
  if (kp < 5) return new Color("#fbbf24", 1);
  return new Color("#f87171", 1);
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
function addCard(parent, title, value, color) {
  const card = parent.addStack();
  card.layoutVertically();
  card.backgroundColor = CARD_BG;
  card.cornerRadius = 9;
  card.setPadding(4, 8, 4, 8);
  card.size = new Size(103, 36);
  const t = card.addText(title);
  t.font = Font.semiboldSystemFont(8); t.textColor = FAINT; t.lineLimit = 1;
  card.addSpacer(2);
  const v = card.addText(value);
  v.font = Font.boldSystemFont(12); v.textColor = color || WHITE; v.lineLimit = 1;
  v.minimumScaleFactor = 0.7;
}

async function fetchJSON(url, timeout) {
  const req = new Request(url);
  req.timeoutInterval = timeout || 15;
  return await req.loadJSON();
}

async function createWidget() {
  const w = new ListWidget();
  const grad = new LinearGradient();
  grad.locations = [0, 1];
  grad.colors = [new Color("#1e1b4b"), new Color("#020617")];
  w.backgroundGradient = grad;
  w.setPadding(8, 12, 6, 12);
  w.refreshAfterDate = new Date(Date.now() + 10 * 60 * 1000);

  // Live location
  let lat = 38.7965, lon = -76.8721;
  try {
    Location.setAccuracyToThreeKilometers();
    const loc = await Location.current();
    lat = loc.latitude; lon = loc.longitude;
  } catch (e) {}

  // Header
  const header = w.addStack();
  header.layoutHorizontally(); header.centerAlignContent();
  addSymbol(header, "globe.americas.fill", 12, ACCENT);
  header.addSpacer(4);
  const title = header.addText("SPACE HUD");
  title.font = Font.boldSystemFont(12); title.textColor = WHITE; title.lineLimit = 1;
  header.addSpacer();
  const tag = header.addText("ISS • SPACE WEATHER");
  tag.font = Font.semiboldSystemFont(8); tag.textColor = ACCENT; tag.lineLimit = 1;

  w.addSpacer(4);

  // ISS (units=miles: altitude mi, velocity mph, footprint mi)
  let iss = null, issErr = false;
  try {
    iss = await fetchJSON("https://api.wheretheiss.at/v1/satellites/25544?units=miles");
    if (!iss || iss.latitude == null) issErr = true;
  } catch (e) { issErr = true; }

  if (issErr) {
    const t = w.addText("ISS feed didn't respond. Tap to retry in a minute.");
    t.font = Font.systemFont(11); t.textColor = FAINT;
  } else {
    const dMi = distMiles(lat, lon, iss.latitude, iss.longitude);
    const brg = bearingTo(lat, lon, iss.latitude, iss.longitude);
    const inView = iss.footprint != null && dMi < iss.footprint / 2;

    const big = w.addStack();
    big.layoutHorizontally(); big.centerAlignContent();
    const dist = big.addText(`${Math.round(dMi).toLocaleString()} mi`);
    dist.font = Font.systemFont(30); dist.textColor = ACCENT; dist.minimumScaleFactor = 0.8;
    big.addSpacer(8);
    const bcol = big.addStack(); bcol.layoutVertically();
    const b1 = bcol.addText(`ISS is ${brg.dir} of you (${brg.deg}°)`);
    b1.font = Font.boldSystemFont(11); b1.textColor = WHITE; b1.lineLimit = 1;
    const b2 = bcol.addText(inView ? "ABOVE YOUR HORIZON — look up!" : (iss.visibility === "eclipsed" ? "In Earth's shadow right now" : "Below your horizon right now"));
    b2.font = Font.systemFont(9.5);
    b2.textColor = inView ? new Color("#4ade80", 1) : FAINT;
    b2.lineLimit = 1; b2.minimumScaleFactor = 0.75;

    const detail = w.addText(
      `Lat ${iss.latitude.toFixed(2)}° • Lon ${iss.longitude.toFixed(2)}° • Alt ${Math.round(iss.altitude)} mi • ${Math.round(iss.velocity).toLocaleString()} mph • ${iss.visibility === "eclipsed" ? "Eclipsed" : "In daylight"}`
    );
    detail.font = Font.systemFont(9.5); detail.textColor = FAINT; detail.lineLimit = 1;
    detail.minimumScaleFactor = 0.7;
  }

  w.addSpacer(5);

  // Space weather: Kp + solar wind (each fails independently)
  let kp = null, windSpeed = null, windDensity = null;
  try {
    const kjson = await fetchJSON("https://services.swpc.noaa.gov/products/noaa-planetary-k-index.json");
    if (Array.isArray(kjson) && kjson.length) {
      const last = kjson[kjson.length - 1];
      if (Array.isArray(last)) {
        const hdr = kjson[0];
        const ki = hdr.indexOf("Kp");
        kp = parseFloat(last[ki >= 0 ? ki : 1]);
      } else if (last && last.Kp != null) {
        kp = parseFloat(last.Kp);
      }
      if (isNaN(kp)) kp = null;
    }
  } catch (e) {}
  try {
    const pjson = await fetchJSON("https://services.swpc.noaa.gov/products/solar-wind/plasma-5-minute.json");
    if (Array.isArray(pjson) && pjson.length > 1) {
      for (let i = pjson.length - 1; i >= 1; i--) {
        const row = pjson[i];
        if (Array.isArray(row) && row[2] != null && row[2] !== "") {
          windDensity = parseFloat(row[1]);
          windSpeed = parseFloat(row[2]);
          break;
        }
      }
    }
  } catch (e) {}

  const cards = w.addStack();
  cards.layoutHorizontally(); cards.spacing = 5;
  addCard(cards, "KP INDEX", kp != null ? `${kp.toFixed(1)} • ${kpLabel(kp)}` : "—", kpColor(kp));
  addCard(cards, "SOLAR WIND", windSpeed != null && !isNaN(windSpeed) ? `${Math.round(windSpeed)} km/s` : "—");
  addCard(cards, "DENSITY", windDensity != null && !isNaN(windDensity) ? `${windDensity.toFixed(1)} p/cm³` : "—");

  w.addSpacer(5);
  const foot = w.addText("ISS: wheretheiss.at • Kp + solar wind: NOAA SWPC (DSCOVR) • Orbits every ~93 min");
  foot.font = Font.systemFont(8.5); foot.textColor = FAINT; foot.lineLimit = 1;
  foot.minimumScaleFactor = 0.7;

  return w;
}

const widget = await createWidget();
if (config.runsInWidget) Script.setWidget(widget); else widget.presentMedium();
Script.complete();
