// AircraftOverhead v2 — Scriptable widget (Medium)
// V2 adds AIRCRAFT TYPE + TAIL NUMBER (registration) for each plane.
// How: OpenSky gives live position/callsign and the ICAO24 hex code, but NOT
// type or tail. So each hex is looked up in adsbdb.com — a free, no-key
// aircraft database — which returns type, icao_type, and registration.
// Lookups are CACHED on-device for 30 days (type/tail don't change), so
// repeat aircraft cost zero extra requests.
// Layout is two compact lines per aircraft, closest 4 aircraft — that's
// what fits a Medium widget with the extra info and no clipping.
// Note: military / government aircraft are often NOT in the civil database —
// those rows show the hex code and "Type unknown" instead of a tail.
// Paste OVER your existing AircraftOverhead script so settings stay the same.

const RANGE_DEG_LAT = 0.55;
const RANGE_DEG_LON = 0.75;
const MAX_ROWS = 4;
const CACHE_FILE = "aircraft_cache.json";
const CACHE_KEEP_MS = 30 * 24 * 60 * 60 * 1000;
const WHITE = Color.white();
const FAINT = new Color("#ffffff", 0.8);
const ACCENT = new Color("#4ade80", 1);
const BG = ["#052e16", "#020617"];

function distMiles(lat1, lon1, lat2, lon2) {
  const R = 3958.8, rad = Math.PI / 180;
  const dLat = (lat2 - lat1) * rad, dLon = (lon2 - lon1) * rad;
  const a = Math.sin(dLat / 2) ** 2 + Math.cos(lat1 * rad) * Math.cos(lat2 * rad) * Math.sin(dLon / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(a));
}
function compass(deg) {
  if (deg == null) return "—";
  return ["N", "NE", "E", "SE", "S", "SW", "W", "NW"][Math.round(deg / 45) % 8];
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

// ---------- Type/tail cache ----------
function cachePath() {
  const fm = FileManager.local();
  return fm.joinPath(fm.documentsDirectory(), CACHE_FILE);
}
function loadCache() {
  try {
    const fm = FileManager.local();
    const p = cachePath();
    if (fm.fileExists(p)) return JSON.parse(fm.readString(p)) || {};
  } catch (e) {}
  return {};
}
function saveCache(cache) {
  try { FileManager.local().writeString(cachePath(), JSON.stringify(cache)); } catch (e) {}
}

async function lookupAircraft(icao24, cache) {
  const key = (icao24 || "").toLowerCase();
  if (!key) return null;
  const hit = cache[key];
  if (hit && Date.now() - hit.t < CACHE_KEEP_MS) return hit;

  let result = { reg: null, type: null, icaoType: null, t: Date.now() };
  // Primary: adsbdb
  try {
    const req = new Request(`https://api.adsbdb.com/v0/aircraft/${key}`);
    req.timeoutInterval = 10;
    const text = await req.loadString();
    if (req.response.statusCode === 200 && text) {
      const json = JSON.parse(text);
      const ac = json && json.response ? json.response.aircraft : null;
      if (ac) {
        result = {
          reg: ac.registration || null,
          type: ac.type || null,
          icaoType: ac.icao_type || null,
          t: Date.now(),
        };
      }
    }
  } catch (e) {}
  // Fallback: hexdb.io (type code + registration)
  if (!result.reg && !result.icaoType) {
    try {
      const req = new Request(`https://hexdb.io/api/v1/aircraft/${key}`);
      req.timeoutInterval = 10;
      const text = await req.loadString();
      if (req.response.statusCode === 200 && text) {
        const json = JSON.parse(text);
        if (json && (json.Registration || json.ICAOTypeCode)) {
          result.reg = json.Registration || result.reg;
          result.icaoType = json.ICAOTypeCode || result.icaoType;
          result.type = json.Type || result.type;
          result.t = Date.now();
        }
      }
    } catch (e) {}
  }
  cache[key] = result;
  return result;
}

async function createWidget() {
  const w = new ListWidget();
  const grad = new LinearGradient();
  grad.locations = [0, 1];
  grad.colors = [new Color(BG[0]), new Color(BG[1])];
  w.backgroundGradient = grad;
  w.setPadding(8, 12, 6, 12);
  w.refreshAfterDate = new Date(Date.now() + 15 * 60 * 1000);

  // Live location
  let lat = 38.7965, lon = -76.8721, place = "Joint Base Andrews (fallback)";
  try {
    Location.setAccuracyToThreeKilometers();
    const loc = await Location.current();
    lat = loc.latitude; lon = loc.longitude; place = "Overhead Near You";
    try {
      const places = await Location.reverseGeocode(lat, lon);
      if (places && places.length) {
        const p = places[0];
        place = "Overhead — " + (p.locality || p.name || "Current Location");
      }
    } catch (e) {}
  } catch (e) {}

  const header = w.addStack();
  header.layoutHorizontally(); header.centerAlignContent();
  addSymbol(header, "airplane", 12, ACCENT);
  header.addSpacer(4);
  const title = header.addText(place);
  title.font = Font.boldSystemFont(12); title.textColor = WHITE; title.lineLimit = 1;
  header.addSpacer();
  const sub = header.addText("LIVE • OpenSky + adsbdb");
  sub.font = Font.semiboldSystemFont(8); sub.textColor = ACCENT; sub.lineLimit = 1;

  w.addSpacer(4);

  let planes = [];
  let errorMsg = null;
  try {
    const url = `https://opensky-network.org/api/states/all?lamin=${lat - RANGE_DEG_LAT}&lomin=${lon - RANGE_DEG_LON}&lamax=${lat + RANGE_DEG_LAT}&lomax=${lon + RANGE_DEG_LON}`;
    const req = new Request(url);
    req.timeoutInterval = 20;
    const json = await req.loadJSON();
    const states = json.states || [];
    planes = states
      .filter(s => s[5] != null && s[6] != null && !s[8])
      .map(s => ({
        icao24: (s[0] || "").toLowerCase(),
        callsign: (s[1] || "").trim() || (s[0] || "").toUpperCase(),
        lon: s[5], lat: s[6],
        altFt: s[7] != null ? Math.round(s[7] * 3.28084) : null,
        speedKt: s[9] != null ? Math.round(s[9] * 1.94384) : null,
        track: s[10],
        vRate: s[11],
        dist: distMiles(lat, lon, s[6], s[5]),
        meta: null,
      }))
      .sort((a, b) => a.dist - b.dist)
      .slice(0, MAX_ROWS);
  } catch (e) {
    errorMsg = "OpenSky didn't respond (rate limit is common). Tap to retry.";
  }

  if (errorMsg) {
    const t = w.addText(errorMsg);
    t.font = Font.systemFont(11); t.textColor = FAINT;
    return w;
  }
  if (!planes.length) {
    const t = w.addText("No aircraft in the box around you right now.\nTry again in a few minutes — sky changes fast.");
    t.font = Font.systemFont(11); t.textColor = FAINT;
    return w;
  }

  // Enrich with type + tail (cached)
  const cache = loadCache();
  await Promise.all(planes.map(async p => { p.meta = await lookupAircraft(p.icao24, cache); }));
  saveCache(cache);

  for (const p of planes) {
    const tail = p.meta && p.meta.reg ? p.meta.reg : null;
    const typeCode = p.meta && p.meta.icaoType ? p.meta.icaoType : null;
    const typeName = p.meta && p.meta.type ? p.meta.type : null;

    // Line 1: CALLSIGN • TAIL ............ distance
    const line1 = w.addStack();
    line1.layoutHorizontally(); line1.centerAlignContent();
    const cs = line1.addText(p.callsign);
    cs.font = Font.boldSystemFont(12); cs.textColor = WHITE; cs.lineLimit = 1;
    cs.minimumScaleFactor = 0.8;
    line1.addSpacer(5);
    const tl = line1.addText(tail ? tail : p.icao24.toUpperCase());
    tl.font = Font.semiboldSystemFont(11); tl.textColor = ACCENT; tl.lineLimit = 1;
    line1.addSpacer();
    const d = line1.addText(`${p.dist.toFixed(1)} mi`);
    d.font = Font.boldSystemFont(11); d.textColor = ACCENT; d.lineLimit = 1;

    // Line 2: TYPE • alt • speed • heading • climb/descent
    const climb = p.vRate == null ? "" : (p.vRate > 0.5 ? " • ↑ climbing" : (p.vRate < -0.5 ? " • ↓ descending" : ""));
    const typeText = typeCode ? (typeName ? `${typeName} (${typeCode})` : typeCode) : "Type unknown";
    const line2 = w.addText(
      `${typeText} • ${p.altFt != null ? p.altFt.toLocaleString() + " ft" : "— ft"} • ${p.speedKt != null ? p.speedKt + " kt" : "— kt"} ${compass(p.track)}${climb}`
    );
    line2.font = Font.systemFont(9.5); line2.textColor = FAINT; line2.lineLimit = 1;
    line2.minimumScaleFactor = 0.65;

    w.addSpacer(4);
  }

  const foot = w.addText(`Closest ${planes.length} • Type/tail from adsbdb — military jets often unlisted`);
  foot.font = Font.systemFont(8.5); foot.textColor = FAINT; foot.lineLimit = 1;
  return w;
}

const widget = await createWidget();
if (config.runsInWidget) Script.setWidget(widget); else widget.presentMedium();
Script.complete();
