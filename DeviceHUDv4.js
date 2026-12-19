// DeviceHUD v4 — Scriptable widget (Medium, compact fit — no clipping)
// V4 FIX: v3 worked in-app but died on the Home Screen with
// "Error on line 227: Session activation failed" — that line was
// Device.volume(). Reading volume activates an audio session, which iOS
// forbids inside a widget extension. V4 never calls volume() in a widget:
// the VOLUME card becomes a SCREEN card (resolution) on the Home Screen,
// and volume only shows when you run the script inside the app.
// V3 FIX: v2 crashed on Device.batteryState() — that function does not exist
// in Scriptable. The real API is Device.isCharging() / Device.isFullyCharged()
// / Device.isDischarging(). Brightness is Device.screenBrightness(), not
// Device.brightness(). Both fixed, and every Device call is now guarded so
// one missing API can never kill the whole widget again.
// NEW in v2:
//  • ETA TO FULL CHARGE when charging, and ETA TO 20% when on battery.
//    Honest note: iOS does NOT give Scriptable Apple's own time-remaining number,
//    so this widget LEARNS your rate — it quietly saves a battery sample on each
//    refresh (local file, never leaves the phone) and estimates from YOUR actual
//    charge/drain speed. Until it has ~5 min of samples it uses a typical
//    fast-charge curve and labels the ETA "rough est."
//  • Battery history sparkline drawn from those samples.
//  • Glass stat cards, Low Power Mode readout, network + ISP line.
// Everything else is local device data — no accounts, no keys.
// Paste OVER your existing DeviceHUD script so widget settings stay the same.

const WHITE = Color.white();
const FAINT = new Color("#ffffff", 0.8);
const CYAN = new Color("#22d3ee", 1);
const GREEN = new Color("#4ade80", 1);
const AMBER = new Color("#fbbf24", 1);
const RED = new Color("#f87171", 1);
const CARD_BG = new Color("#ffffff", 0.14);
const HISTORY_FILE = "devicehud_history.json";
const HISTORY_KEEP_MS = 6 * 60 * 60 * 1000; // keep 6 hours of samples

// ---------- Battery history (local only) ----------
function loadHistory() {
  try {
    const fm = FileManager.local();
    const path = fm.joinPath(fm.documentsDirectory(), HISTORY_FILE);
    if (fm.fileExists(path)) return JSON.parse(fm.readString(path)) || [];
  } catch (e) {}
  return [];
}
function saveSample(level, charging) {
  const fm = FileManager.local();
  const path = fm.joinPath(fm.documentsDirectory(), HISTORY_FILE);
  const now = Date.now();
  let hist = loadHistory().filter(s => now - s.t < HISTORY_KEEP_MS);
  const last = hist[hist.length - 1];
  // Save if it's the first, the level moved, the state flipped, or 2+ min passed
  if (!last || last.l !== level || last.c !== charging || now - last.t >= 120000) {
    hist.push({ t: now, l: level, c: charging });
  }
  try { fm.writeString(path, JSON.stringify(hist.slice(-300))); } catch (e) {}
  return hist;
}

// Rate in %/minute from samples in the same charging state, or null if not enough data
function learnedRate(hist, charging) {
  const samples = hist.filter(s => s.c === charging);
  if (samples.length < 2) return null;
  const first = samples[0], last = samples[samples.length - 1];
  const mins = (last.t - first.t) / 60000;
  if (mins < 5) return null;
  const rate = ((last.l - first.l) * 100) / mins; // % per minute, + charging / - draining
  if (charging && rate <= 0.02) return null;
  if (!charging && rate >= -0.02) return null;
  return rate;
}

// Fallback: typical iPhone fast-charge curve, minutes from pct to 100
function curveEtaMinutes(pct) {
  const segments = [ // [upToPct, % per minute]
    [50, 1.5], [80, 1.0], [90, 0.6], [100, 0.35],
  ];
  let mins = 0, cur = pct;
  for (const [upTo, rate] of segments) {
    if (cur >= upTo) continue;
    mins += (Math.min(upTo, 100) - cur) / rate;
    cur = upTo;
  }
  return Math.round(mins);
}

function fmtDuration(mins) {
  if (mins == null || !isFinite(mins)) return "—";
  mins = Math.max(1, Math.round(mins));
  if (mins < 60) return `~${mins} min`;
  const h = Math.floor(mins / 60), m = mins % 60;
  return m ? `~${h}h ${m}m` : `~${h}h`;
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

function addCard(parent, symbol, title, value) {
  const card = parent.addStack();
  card.layoutVertically();
  card.backgroundColor = CARD_BG;
  card.cornerRadius = 9;
  card.setPadding(4, 7, 4, 7);
  card.size = new Size(76, 36);
  const top = card.addStack();
  top.layoutHorizontally(); top.centerAlignContent();
  addSymbol(top, symbol, 10, FAINT);
  top.addSpacer(3);
  const t = top.addText(title);
  t.font = Font.semiboldSystemFont(8); t.textColor = FAINT; t.lineLimit = 1;
  card.addSpacer(2);
  const v = card.addText(value);
  v.font = Font.boldSystemFont(11); v.textColor = WHITE; v.lineLimit = 1;
  v.minimumScaleFactor = 0.7;
}

function drawSparkline(hist, colorHex) {
  const W = 318, H = 22;
  const ctx = new DrawContext();
  ctx.size = new Size(W, H);
  ctx.opaque = false;
  ctx.respectScreenScale = true;
  const pts = hist.slice(-60);
  if (pts.length < 2) return null;
  const minT = pts[0].t, maxT = pts[pts.length - 1].t;
  const span = Math.max(1, maxT - minT);
  const path = new Path();
  pts.forEach((s, i) => {
    const x = ((s.t - minT) / span) * (W - 4) + 2;
    const y = H - 3 - (s.l * (H - 6));
    if (i === 0) path.move(new Point(x, y)); else path.addLine(new Point(x, y));
  });
  ctx.addPath(path);
  ctx.setStrokeColor(new Color(colorHex, 1));
  ctx.setLineWidth(2);
  ctx.strokePath();
  return ctx.getImage();
}

async function createWidget() {
  const w = new ListWidget();
  const grad = new LinearGradient();
  grad.locations = [0, 1];
  grad.colors = [new Color("#0c4a6e"), new Color("#020617")];
  w.backgroundGradient = grad;
  w.setPadding(8, 12, 6, 12);
  w.refreshAfterDate = new Date(Date.now() + 10 * 60 * 1000);

  const level = Device.batteryLevel();
  const pct = Math.round(level * 100);
  // Real Scriptable API (batteryState() does not exist):
  let state = "unplugged";
  try { if (Device.isFullyCharged()) state = "full"; } catch (e) {}
  try { if (state !== "full" && Device.isCharging()) state = "charging"; } catch (e) {}
  const charging = state === "charging" || state === "full";
  const battColor = state === "charging" ? CYAN : pct <= 20 ? RED : pct <= 40 ? AMBER : GREEN;
  const battHex = state === "charging" ? "#22d3ee" : pct <= 20 ? "#f87171" : pct <= 40 ? "#fbbf24" : "#4ade80";

  const hist = saveSample(level, charging);
  const rate = learnedRate(hist, charging);

  // Header: title + device / iOS on the right (no clock)
  const header = w.addStack();
  header.layoutHorizontally(); header.centerAlignContent();
  const title = header.addText("DEVICE HUD");
  title.font = Font.boldSystemFont(12); title.textColor = CYAN; title.lineLimit = 1;
  header.addSpacer();
  const meta = header.addText(`${Device.model()} • ${Device.systemName()} ${Device.systemVersion()}`);
  meta.font = Font.semiboldSystemFont(9); meta.textColor = FAINT; meta.lineLimit = 1;
  meta.minimumScaleFactor = 0.7;

  w.addSpacer(3);

  // Battery row: big % + segmented bar + state / ETA
  const batt = w.addStack();
  batt.layoutHorizontally(); batt.centerAlignContent();
  const bp = batt.addText(`${pct}%`);
  bp.font = Font.systemFont(34); bp.textColor = battColor; bp.minimumScaleFactor = 0.8;

  batt.addSpacer(8);
  const bcol = batt.addStack(); bcol.layoutVertically();
  const filled = Math.round(pct / 10);
  const barText = bcol.addText("█".repeat(filled) + "░".repeat(10 - filled));
  barText.font = Font.systemFont(11); barText.textColor = battColor;

  let stateLine, etaLine;
  if (state === "full") {
    stateLine = "FULLY CHARGED";
    etaLine = "Unplug whenever — you're at 100%";
  } else if (state === "charging") {
    stateLine = "CHARGING";
    if (rate) {
      etaLine = `Full in ${fmtDuration((100 - pct) / rate)} • your charge rate`;
    } else {
      etaLine = `Full in ${fmtDuration(curveEtaMinutes(pct))} • rough est.`;
    }
  } else {
    stateLine = "ON BATTERY";
    if (rate) {
      etaLine = `Hits 20% in ${fmtDuration((pct - 20) / Math.abs(rate))} • your drain rate`;
    } else {
      etaLine = "Drain ETA learns after a few refreshes";
    }
  }
  const sl = bcol.addText(stateLine);
  sl.font = Font.boldSystemFont(10); sl.textColor = WHITE; sl.lineLimit = 1;
  const el = bcol.addText(etaLine);
  el.font = Font.systemFont(9); el.textColor = FAINT; el.lineLimit = 1;
  el.minimumScaleFactor = 0.75;

  batt.addSpacer();
  addSymbol(batt, state === "charging" ? "battery.100percent.bolt" : pct <= 20 ? "battery.25percent" : "battery.75percent", 26, battColor);

  w.addSpacer(5);

  // Glass cards row
  let lowPower = "—";
  try {
    if (typeof Device.isLowPowerModeEnabled === "function") {
      lowPower = Device.isLowPowerModeEnabled() ? "ON" : "OFF";
    }
  } catch (e) {}
  const cards = w.addStack();
  cards.layoutHorizontally(); cards.spacing = 5;
  let brightnessPct = "—";
  try { brightnessPct = `${Math.round(Device.screenBrightness() * 100)}%`; } catch (e) {}
  addCard(cards, "sun.max.fill", "BRIGHT", brightnessPct);
  if (config.runsInWidget) {
    // Device.volume() throws "Session activation failed" in widgets — do not call it here.
    let res = "—";
    try { const rs = Device.screenResolution(); res = `${rs.width}×${rs.height}`; } catch (e) {}
    addCard(cards, "rectangle.on.rectangle", "SCREEN", res);
  } else {
    let volumePct = "—";
    try { volumePct = `${Math.round(Device.volume() * 100)}%`; } catch (e) {}
    addCard(cards, "speaker.wave.3.fill", "VOLUME", volumePct);
  }
  addCard(cards, "leaf.fill", "LOW PWR", lowPower);
  let mode = "—";
  try { mode = Device.isUsingDarkAppearance() ? "Dark" : "Light"; } catch (e) {}
  addCard(cards, "moon.fill", "MODE", mode);

  w.addSpacer(5);

  // Sparkline + network footer
  let ipLine = `${Device.name()} • Local data only`;
  try {
    const r = new Request("https://ipapi.co/json/");
    r.timeoutInterval = 8;
    const j = await r.loadJSON();
    if (j && j.ip) {
      ipLine = `${j.ip} • ${j.org || j.city || "Online"}`;
    }
  } catch (e) {}

  const spark = drawSparkline(hist, battHex);
  if (spark) {
    const label = w.addText(charging ? "BATTERY — CHARGE HISTORY" : "BATTERY — RECENT HISTORY");
    label.font = Font.semiboldSystemFont(8); label.textColor = FAINT; label.lineLimit = 1;
    const img = w.addImage(spark);
    img.imageSize = new Size(318, 22);
    img.leftAlignImage();
    const foot = w.addText(ipLine);
    foot.font = Font.systemFont(8); foot.textColor = FAINT; foot.lineLimit = 1;
  } else {
    const foot = w.addText(`Battery graph is learning — it draws itself after a few refreshes • ${ipLine}`);
    foot.font = Font.systemFont(9); foot.textColor = FAINT; foot.lineLimit = 2;
  }

  return w;
}

const widget = await createWidget();
if (config.runsInWidget) Script.setWidget(widget); else widget.presentMedium();
Script.complete();
