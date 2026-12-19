// Moon — Scriptable SMALL widget
// Pure math, no internet, no API key: moon phase, % illuminated,
// and days to the next full / new moon. The moon is drawn fresh
// each refresh with the real terminator curve for tonight.
// Install: new Scriptable script named MoonWidget, paste this,
// run once in the app, then add a SMALL Scriptable widget and
// pick MoonWidget (When Interacting: Run Script).

const SYNODIC = 29.53058867; // days between new moons
const REF_NEW_MOON = Date.UTC(2000, 0, 6, 18, 14); // known new moon

function moonInfo(now) {
  const age = (((now - REF_NEW_MOON) / 86400000) % SYNODIC + SYNODIC) % SYNODIC;
  const theta = (2 * Math.PI * age) / SYNODIC;
  const illumination = (1 - Math.cos(theta)) / 2;
  const names = [
    "New Moon", "Waxing Crescent", "First Quarter", "Waxing Gibbous",
    "Full Moon", "Waning Gibbous", "Last Quarter", "Waning Crescent",
  ];
  const idx = Math.floor(((age / SYNODIC) * 8 + 0.5)) % 8;
  const toFull = (SYNODIC / 2 - age + SYNODIC) % SYNODIC;
  const toNew = (SYNODIC - age) % SYNODIC;
  return { age, theta, illumination, name: names[idx], toFull, toNew };
}

function drawMoon(info) {
  const S = 240, C = S / 2, R = 104;
  const ctx = new DrawContext();
  ctx.size = new Size(S, S);
  ctx.opaque = false;
  ctx.respectScreenScale = true;

  // Soft glow behind the moon, stronger the fuller it is
  for (let i = 4; i >= 1; i--) {
    ctx.setFillColor(new Color("#fde68a", 0.02 + 0.025 * info.illumination));
    const rr = R + i * 7;
    ctx.fillEllipse(new Rect(C - rr, C - rr, rr * 2, rr * 2));
  }

  // Dark side of the disc
  ctx.setFillColor(new Color("#1e293b", 1));
  ctx.fillEllipse(new Rect(C - R, C - R, R * 2, R * 2));

  // Lit side, drawn row by row so the terminator curves correctly.
  // Waxing: light grows from the right. Waning: light shrinks to the left.
  const waxing = info.age < SYNODIC / 2;
  const cosT = Math.cos(info.theta);
  ctx.setFillColor(new Color("#fef3c7", 1));
  for (let y = -R; y <= R; y += 2) {
    const chord = Math.sqrt(Math.max(0, R * R - y * y));
    if (chord < 1) continue;
    const term = (waxing ? cosT : -cosT) * chord;
    const x0 = waxing ? term : -chord;
    const x1 = waxing ? chord : term;
    if (x1 - x0 < 0.5) continue;
    ctx.fillRect(new Rect(C + x0, C + y, x1 - x0, 2.2));
  }

  // A few craters, only where that spot is actually lit tonight
  const craters = [[-34, -28, 15], [22, -44, 11], [40, 18, 17], [-12, 38, 12], [8, 4, 9]];
  ctx.setFillColor(new Color("#d6c48f", 0.55));
  for (const [cx, cy, cr] of craters) {
    const chord = Math.sqrt(Math.max(0, R * R - cy * cy));
    const term = (waxing ? cosT : -cosT) * chord;
    const lit = waxing ? cx > term + cr : cx < term - cr;
    if (lit) ctx.fillEllipse(new Rect(C + cx - cr, C + cy - cr, cr * 2, cr * 2));
  }

  // Rim
  ctx.setStrokeColor(new Color("#ffffff", 0.25));
  ctx.setLineWidth(2);
  ctx.strokeEllipse(new Rect(C - R, C - R, R * 2, R * 2));

  return ctx.getImage();
}

function drawBackground() {
  const W = 360, H = 360;
  const ctx = new DrawContext();
  ctx.size = new Size(W, H);
  ctx.opaque = true;
  ctx.respectScreenScale = false;
  for (let i = 0; i < 40; i++) {
    const t = i / 40;
    const r = Math.round(10 + (2 - 10) * t);
    const g = Math.round(16 + (4 - 16) * t);
    const b = Math.round(42 + (16 - 42) * t);
    ctx.setFillColor(new Color(`#${[r, g, b].map(x => x.toString(16).padStart(2, "0")).join("")}`, 1));
    ctx.fillRect(new Rect(0, (H / 40) * i, W, H / 40 + 1));
  }
  // Deterministic stars (same sky every refresh, no flicker)
  let seed = 1234567;
  const rand = () => { seed = (seed * 1103515245 + 12345) % 2147483648; return seed / 2147483648; };
  for (let i = 0; i < 70; i++) {
    const x = rand() * W, y = rand() * H, s = rand() < 0.15 ? 2.4 : 1.3;
    ctx.setFillColor(new Color("#ffffff", 0.25 + rand() * 0.6));
    ctx.fillEllipse(new Rect(x, y, s, s));
  }
  return ctx.getImage();
}

function createWidget() {
  const info = moonInfo(Date.now());
  const pct = Math.round(info.illumination * 100);
  const next = info.toFull < info.toNew
    ? `Full in ~${Math.max(0, Math.round(info.toFull))}d`
    : `New in ~${Math.max(0, Math.round(info.toNew))}d`;

  const w = new ListWidget();
  try { w.backgroundImage = drawBackground(); } catch (e) {
    w.backgroundColor = new Color("#0a102a", 1);
  }
  w.setPadding(9, 10, 8, 10);
  // Phase barely moves hour to hour; refresh a few times a day.
  w.refreshAfterDate = new Date(Date.now() + 6 * 60 * 60 * 1000);

  const title = w.addText("MOON TONIGHT");
  title.font = Font.boldSystemFont(9);
  title.textColor = new Color("#fde68a", 0.9);
  title.centerAlignText();
  title.lineLimit = 1;

  w.addSpacer(2);
  const img = w.addImage(drawMoon(info));
  img.imageSize = new Size(84, 84);
  img.centerAlignImage();

  w.addSpacer(3);
  const name = w.addText(info.name);
  name.font = Font.boldSystemFont(13);
  name.textColor = Color.white();
  name.centerAlignText();
  name.lineLimit = 1;
  name.minimumScaleFactor = 0.75;

  const sub = w.addText(`${pct}% lit • ${next}`);
  sub.font = Font.systemFont(10);
  sub.textColor = new Color("#ffffff", 0.82);
  sub.centerAlignText();
  sub.lineLimit = 1;
  sub.minimumScaleFactor = 0.75;

  return w;
}

const widget = createWidget();
if (config.runsInWidget) Script.setWidget(widget); else widget.presentSmall();
Script.complete();
