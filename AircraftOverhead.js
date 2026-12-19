// AircraftOverhead — Scriptable widget
// Shows the closest aircraft to YOUR CURRENT LOCATION (not a fixed place).
// Data: OpenSky Network (free, anonymous — can be rate-limited, widget handles that).
// Medium widget. Refresh request: 15 min. Tap (Run Script) to force refresh.

const RANGE_DEG_LAT = 0.55; // ~38 miles north/south
const RANGE_DEG_LON = 0.75;
const MAX_ROWS = 5;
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
  return ["N","NE","E","SE","S","SW","W","NW"][Math.round(deg / 45) % 8];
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

async function createWidget() {
  const w = new ListWidget();
  const grad = new LinearGradient();
  grad.locations = [0, 1];
  grad.colors = [new Color(BG[0]), new Color(BG[1])];
  w.backgroundGradient = grad;
  w.setPadding(8, 12, 6, 12);
  w.refreshAfterDate = new Date(Date.now() + 15 * 60 * 1000);

  // Location (live)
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
  const sub = header.addText("LIVE • OpenSky");
  sub.font = Font.semiboldSystemFont(9); sub.textColor = ACCENT;

  w.addSpacer(4);

  // Fetch aircraft in a box around you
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
        callsign: (s[1] || "").trim() || s[0].toUpperCase(),
        country: s[2] || "",
        lon: s[5], lat: s[6],
        altFt: s[7] != null ? Math.round(s[7] * 3.28084) : null,
        speedKt: s[9] != null ? Math.round(s[9] * 1.94384) : null,
        track: s[10],
        vRate: s[11],
        dist: distMiles(lat, lon, s[6], s[5]),
      }))
      .sort((a, b) => a.dist - b.dist)
      .slice(0, MAX_ROWS);
  } catch (e) {
    errorMsg = "OpenSky didn't respond (rate limit is common). Tap to retry.";
  }

  if (errorMsg) {
    const t = w.addText(errorMsg);
    t.font = Font.systemFont(11); t.textColor = FAINT;
  } else if (!planes.length) {
    const t = w.addText("No aircraft in the box around you right now.\nTry again in a few minutes — sky changes fast.");
    t.font = Font.systemFont(11); t.textColor = FAINT;
  } else {
    for (const p of planes) {
      const row = w.addStack();
      row.layoutHorizontally(); row.centerAlignContent();

      const cs = row.addText(p.callsign);
      cs.font = Font.boldSystemFont(12); cs.textColor = WHITE; cs.lineLimit = 1;
      cs.minimumScaleFactor = 0.8;

      row.addSpacer(6);
      const climb = p.vRate == null ? "" : (p.vRate > 0.5 ? " ↑ climbing" : (p.vRate < -0.5 ? " ↓ descending" : ""));
      const detail = row.addText(
        `${p.altFt != null ? p.altFt.toLocaleString() + " ft" : "— ft"} • ${p.speedKt != null ? p.speedKt + " kt" : "— kt"} ${compass(p.track)}${climb}`
      );
      detail.font = Font.systemFont(10); detail.textColor = FAINT; detail.lineLimit = 1;
      detail.minimumScaleFactor = 0.7;

      row.addSpacer();
      const d = row.addText(`${p.dist.toFixed(1)} mi`);
      d.font = Font.boldSystemFont(11); d.textColor = ACCENT; d.lineLimit = 1;
      w.addSpacer(3);
    }
    const foot = w.addText(`Closest ${planes.length} aircraft • sorted by distance from you`);
    foot.font = Font.systemFont(9); foot.textColor = FAINT;
  }
  return w;
}

const widget = await createWidget();
if (config.runsInWidget) Script.setWidget(widget); else widget.presentMedium();
Script.complete();
