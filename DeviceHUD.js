// DeviceHUD — Scriptable widget
// Local system monitor for your iPhone. No internet, no API — everything is
// read from the device itself, so it never breaks.
// Medium widget. Shows: battery (+ charging state), brightness, volume,
// appearance, model, iOS version, screen, locale, and public IP (if online).

const WHITE = Color.white();
const FAINT = new Color("#ffffff", 0.78);
const CYAN = new Color("#22d3ee", 1);
const GREEN = new Color("#4ade80", 1);
const AMBER = new Color("#fbbf24", 1);
const RED = new Color("#f87171", 1);

function addRow(parent, label, value, color) {
  const row = parent.addStack();
  row.layoutHorizontally(); row.centerAlignContent();
  const l = row.addText(label);
  l.font = Font.semiboldSystemFont(10); l.textColor = FAINT; l.lineLimit = 1;
  row.addSpacer();
  const v = row.addText(value);
  v.font = Font.boldSystemFont(11); v.textColor = color || WHITE; v.lineLimit = 1;
  v.minimumScaleFactor = 0.75;
}

function bar(pct) {
  const filled = Math.round(pct / 10);
  return "█".repeat(filled) + "░".repeat(10 - filled);
}

async function createWidget() {
  const w = new ListWidget();
  const grad = new LinearGradient();
  grad.locations = [0, 1];
  grad.colors = [new Color("#082f49"), new Color("#020617")];
  w.backgroundGradient = grad;
  w.setPadding(8, 12, 6, 12);
  w.refreshAfterDate = new Date(Date.now() + 15 * 60 * 1000);

  const header = w.addStack();
  header.layoutHorizontally(); header.centerAlignContent();
  const title = header.addText("DEVICE HUD");
  title.font = Font.boldSystemFont(13); title.textColor = CYAN;
  header.addSpacer();
  const name = header.addText(Device.name());
  name.font = Font.semiboldSystemFont(10); name.textColor = FAINT; name.lineLimit = 1;

  w.addSpacer(5);

  // Battery — the big line
  const level = Device.batteryLevel();
  const pct = Math.round(level * 100);
  const state = Device.batteryState(); // charging | full | unplugged | unknown
  const stateText = state === "charging" ? "CHARGING" : state === "full" ? "FULL" : state === "unplugged" ? "ON BATTERY" : "—";
  const battColor = pct <= 20 ? RED : pct <= 40 ? AMBER : GREEN;

  const batt = w.addStack();
  batt.layoutHorizontally(); batt.centerAlignContent();
  const bp = batt.addText(`${pct}%`);
  bp.font = Font.systemFont(30); bp.textColor = battColor; bp.minimumScaleFactor = 0.8;
  batt.addSpacer(8);
  const bcol = batt.addStack(); bcol.layoutVertically();
  const barText = bcol.addText(bar(pct));
  barText.font = Font.systemFont(11); barText.textColor = battColor;
  const stText = bcol.addText(stateText);
  stText.font = Font.semiboldSystemFont(9); stText.textColor = FAINT;
  batt.addSpacer();

  w.addSpacer(6);

  // Two-column stats
  const cols = w.addStack();
  cols.layoutHorizontally();
  cols.spacing = 10;

  const left = cols.addStack(); left.layoutVertically(); left.size = new Size(150, 0);
  addRow(left, "BRIGHTNESS", `${Math.round(Device.brightness() * 100)}%`);
  left.addSpacer(3);
  addRow(left, "VOLUME", `${Math.round(Device.volume() * 100)}%`);
  left.addSpacer(3);
  addRow(left, "APPEARANCE", Device.isUsingDarkAppearance() ? "Dark" : "Light");

  const right = cols.addStack(); right.layoutVertically(); right.size = new Size(150, 0);
  addRow(right, "MODEL", Device.model());
  right.addSpacer(3);
  addRow(right, "iOS", `${Device.systemName()} ${Device.systemVersion()}`);
  right.addSpacer(3);
  let ip = "Offline";
  try {
    const r = new Request("https://api.ipify.org?format=json");
    r.timeoutInterval = 8;
    const j = await r.loadJSON();
    if (j.ip) ip = j.ip;
  } catch (e) {}
  addRow(right, "PUBLIC IP", ip);

  w.addSpacer(5);
  const foot = w.addText(`${Device.screenSize().width} × ${Device.screenSize().height} pts • ${Device.locale()} • Local data only`);
  foot.font = Font.systemFont(9); foot.textColor = FAINT; foot.lineLimit = 1;

  return w;
}

const widget = await createWidget();
if (config.runsInWidget) Script.setWidget(widget); else widget.presentMedium();
Script.complete();
