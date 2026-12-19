// DeviceHUD v5 — Scriptable widget (Medium, compact fit)
// V5 changes (Drake's asks):
//  • SCREEN card is GONE. VOLUME is back in the widget.
//    How, after volume crashed v3 on the Home Screen? v3 called
//    Device.volume() unguarded, so iOS's "Session activation failed"
//    killed the widget. v5 calls it inside a guard: if iOS lets the
//    widget read it, you get the LIVE volume. If iOS blocks it in the
//    widget, the widget survives and shows your last volume reading
//    from the app, marked with a * — and every in-app run re-caches it.
//  • ANIMATED-LOOK BACKGROUND: real continuous animation is impossible
//    in iOS widgets (they are snapshots iOS refreshes periodically).
//    So v5 DRAWS a fresh neon background image on every run — gradient,
//    glowing orbs, HUD grid — and the glow position/hue advances with
//    each refresh, so the widget visibly changes like frames of an
//    animation. Accent color follows battery state (cyan charging,
//    green good, amber low, red critical).
// Everything else from v4 stays: learned charge ETA / drain ETA,
// battery sparkline, local history file, no accounts, no keys.
// Paste OVER your existing Device HUD script so settings stay the same.

const WHITE = Color.white();
const FAINT = new Color("#ffffff", 0.82);
const CARD_BG = new Color("#ffffff", 0.13);
const HISTORY_FILE = "devicehud_history.json";
const VOLUME_FILE = "devicehud_volume.json";
const HISTORY_KEEP_MS = 6 * 60 * 60 * 1000;

// ---------- Local storage helpers ----------
function fmPath(name) {
  const fm = FileManager.local();
  return fm.joinPath(fm.documentsDirectory(), name);
}
function loadHistory() {
  try {
    const fm = FileManager.local();
    const p = fmPath(HISTORY_FILE);
    if (fm.fileExists(p)) return JSON.parse(fm.readString(p)) || [];
  } catch (e) {}
  return [];
}
function saveSample(level, charging) {
  const now = Date.now();
  let hist = loadHistory().filter(s => now - s.t < HISTORY_KEEP_MS);
  const last = hist[hist.length - 1];
  if (!last || last.l !== level || last.c !== charging || now - last.t >= 120000) {
    hist.push({ t: now, l: level, c: charging });
  }
  try { FileManager.local().writeString(fmPath(HISTORY_FILE), JSON.stringify(hist.slice(-300))); } catch (e) {}
  return hist;
}
function learnedRate(hist, charging) {
  const samples = hist.filter(s => s.c === charging);
  if (samples.length < 2) return null;
  const first = samples[0], last = samples[samples.length - 1];
  const mins = (last.t - first.t) / 60000;
  if (mins < 5) return null;
  const rate = ((last.l - first.l) * 100) / mins;
  if (charging && rate <= 0.02) return null;
  if (!charging && rate >= -0.02) return null;
  return rate;
}
function curveEtaMinutes(pct) {
  const segments = [[50, 1.5], [80, 1.0], [90, 0.6], [100, 0.35]];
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

// Volume: live if iOS allows it, else last cached reading (marked *).
function getVolume() {
  let live = null;
  try {
    const v = Device.volume();
    if (typeof v === "number" && isFinite(v) && v >= 0) live = v;
  } catch (e) { live = null; }
  if (live !== null) {
    try {
      FileManager.local().writeString(fmPath(VOLUME_FILE), JSON.stringify({ v: live, t: Date.now() }));
    } catch (e) {}
    return { text: `${Math.round(live * 100)}%`, cached: false };
  }
  try {
    const fm = FileManager.local();
    const p = fmPath(VOLUME_FILE);
    if (fm.fileExists(p)) {
      const saved = JSON.parse(fm.readString(p));
      if (saved && typeof saved.v === "number") {
        return { text: `${Math.round(saved.v * 100)}%*`, cached: true };
      }
    }
  } catch (e) {}
  return { text: "—", cached: false };
}

// ---------- Animated-look background (drawn fresh every run) ----------
function lerpColor(c1, c2, t) {
  const r = Math.round(c1[0] + (c2[0] - c1[0]) * t);
  const g = Math.round(c1[1] + (c2[1] - c1[1]) * t);
  const b = Math.round(c1[2] + (c2[2] - c1[2]) * t);
  return new Color(`#${[r, g, b].map(x => x.toString(16).padStart(2, "0")).join("")}`, 1);
}
function drawBackground(accentRGB, accentHex) {
  const W = 720, H = 360;
  const ctx = new DrawContext();
  ctx.size = new Size(W, H);
  ctx.opaque = true;
  ctx.respectScreenScale = false;

  // Vertical gradient, deep navy -> black, drawn as strips
  const top = [8, 30, 54], bottom = [2, 6, 18];
  const strips = 60;
  for (let i = 0; i < strips; i++) {
    ctx.setFillColor(lerpColor(top, bottom, i / strips));
    ctx.fillRect(new Rect(0, (H / strips) * i, W, H / strips + 1));
  }

  // Animation phase: advances every minute, so each refresh is a new "frame"
  const phase = (Date.now() / 60000) % (Math.PI * 2);
  const glowX = W * 0.72 + Math.sin(phase) * 90;
  const glowY = H * 0.28 + Math.cos(phase * 1.3) * 36;
  const glow2X = W * 0.12 + Math.cos(phase) * 60;
  const glow2Y = H * 0.85 + Math.sin(phase * 1.7) * 24;

  // Glowing orbs (layered ellipses, decreasing alpha toward the core)
  for (const [cx, cy, r] of [[glowX, glowY, 210], [glow2X, glow2Y, 150]]) {
    for (let i = 5; i >= 1; i--) {
      ctx.setFillColor(new Color(accentHex, 0.028 * (6 - i)));
      const rr = r * (i / 3);
      ctx.fillEllipse(new Rect(cx - rr, cy - rr, rr * 2, rr * 2));
    }
  }

  // HUD grid: faint verticals + horizon lines in the lower third
  ctx.setStrokeColor(new Color("#ffffff", 0.05));
  ctx.setLineWidth(1);
  for (let x = 0; x <= W; x += 48) {
    const p = new Path(); p.move(new Point(x, 0)); p.addLine(new Point(x, H));
    ctx.addPath(p); ctx.strokePath();
  }
  for (let y = H * 0.62; y <= H; y += 26) {
    const p = new Path(); p.move(new Point(0, y)); p.addLine(new Point(W, y));
    ctx.addPath(p); ctx.strokePath();
  }

  // Accent sweep line that moves with the phase (the "animation" tell)
  const sweepY = H * 0.62 + ((phase * 40) % 78);
  ctx.setStrokeColor(new Color(accentHex, 0.35));
  ctx.setLineWidth(2);
  const sweep = new Path();
  sweep.move(new Point(0, sweepY)); sweep.addLine(new Point(W, sweepY));
  ctx.addPath(sweep); ctx.strokePath();

  // Corner brackets, HUD style
  ctx.setStrokeColor(new Color(accentHex, 0.55));
  ctx.setLineWidth(3);
  const L = 26, M = 10;
  for (const [x, y, dx, dy] of [[M, M, 1, 1], [W - M, M, -1, 1], [M, H - M, 1, -1], [W - M, H - M, -1, -1]]) {
    const p = new Path();
    p.move(new Point(x + L * dx, y));
    p.addLine(new Point(x, y));
    p.addLine(new Point(x, y + L * dy));
    ctx.addPath(p); ctx.strokePath();
  }

  return ctx.getImage();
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

async function createWidget() {
  const level = Device.batteryLevel();
  const pct = Math.round(level * 100);
  let state = "unplugged";
  try { if (Device.isFullyCharged()) state = "full"; } catch (e) {}
  try { if (state !== "full" && Device.isCharging()) state = "charging"; } catch (e) {}
  const charging = state === "charging" || state === "full";

  const accentHex = state === "charging" ? "#22d3ee" : pct <= 20 ? "#f87171" : pct <= 40 ? "#fbbf24" : "#4ade80";
  const accentRGB = state === "charging" ? [34, 211, 238] : pct <= 20 ? [248, 113, 113] : pct <= 40 ? [251, 191, 36] : [74, 222, 128];
  const battColor = new Color(accentHex, 1);

  const w = new ListWidget();
  try { w.backgroundImage = drawBackground(accentRGB, accentHex); } catch (e) {
    const grad = new LinearGradient();
    grad.locations = [0, 1];
    grad.colors = [new Color("#0c4a6e"), new Color("#020617")];
    w.backgroundGradient = grad;
  }
  w.setPadding(8, 12, 6, 12);
  w.refreshAfterDate = new Date(Date.now() + 10 * 60 * 1000);

  const hist = saveSample(level, charging);
  const rate = learnedRate(hist, charging);
  const vol = getVolume();

  // Header
  const header = w.addStack();
  header.layoutHorizontally(); header.centerAlignContent();
  const title = header.addText("DEVICE HUD");
  title.font = Font.boldSystemFont(12); title.textColor = battColor; title.lineLimit = 1;
  header.addSpacer();
  let metaText = "";
  try { metaText = `${Device.model()} • ${Device.systemName()} ${Device.systemVersion()}`; } catch (e) {}
  const meta = header.addText(metaText);
  meta.font = Font.semiboldSystemFont(9); meta.textColor = FAINT; meta.lineLimit = 1;
  meta.minimumScaleFactor = 0.7;

  w.addSpacer(3);

  // Battery row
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
    etaLine = rate
      ? `Full in ${fmtDuration((100 - pct) / rate)} • your charge rate`
      : `Full in ${fmtDuration(curveEtaMinutes(pct))} • rough est.`;
  } else {
    stateLine = "ON BATTERY";
    etaLine = rate
      ? `Hits 20% in ${fmtDuration((pct - 20) / Math.abs(rate))} • your drain rate`
      : "Drain ETA learns after a few refreshes";
  }
  const sl = bcol.addText(stateLine);
  sl.font = Font.boldSystemFont(10); sl.textColor = WHITE; sl.lineLimit = 1;
  const el = bcol.addText(etaLine);
  el.font = Font.systemFont(9); el.textColor = FAINT; el.lineLimit = 1;
  el.minimumScaleFactor = 0.75;
  batt.addSpacer();
  addSymbol(batt, state === "charging" ? "battery.100percent.bolt" : pct <= 20 ? "battery.25percent" : "battery.75percent", 26, battColor);

  w.addSpacer(5);

  // Cards: BRIGHT / VOLUME / LOW PWR / MODE (no screen size)
  let lowPower = "—";
  try {
    if (typeof Device.isLowPowerModeEnabled === "function") {
      lowPower = Device.isLowPowerModeEnabled() ? "ON" : "OFF";
    }
  } catch (e) {}
  let brightnessPct = "—";
  try { brightnessPct = `${Math.round(Device.screenBrightness() * 100)}%`; } catch (e) {}
  let mode = "—";
  try { mode = Device.isUsingDarkAppearance() ? "Dark" : "Light"; } catch (e) {}

  const cards = w.addStack();
  cards.layoutHorizontally(); cards.spacing = 5;
  addCard(cards, "sun.max.fill", "BRIGHT", brightnessPct);
  addCard(cards, "speaker.wave.3.fill", "VOLUME", vol.text);
  addCard(cards, "leaf.fill", "LOW PWR", lowPower);
  addCard(cards, "moon.fill", "MODE", mode);

  w.addSpacer(5);

  // Sparkline + footer
  let ipLine = "Local data only";
  try {
    const r = new Request("https://ipapi.co/json/");
    r.timeoutInterval = 8;
    const j = await r.loadJSON();
    if (j && j.ip) ipLine = `${j.ip} • ${j.org || j.city || "Online"}`;
  } catch (e) {}
  if (vol.cached) ipLine += " • *volume = last in-app reading";

  const spark = drawSparkline(hist, accentHex);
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
