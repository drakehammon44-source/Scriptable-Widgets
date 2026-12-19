// CountdownHUD — Scriptable widget
// *** CHANGE THE DATE WITHOUT TOUCHING CODE ***
// Long-press the widget > Edit Widget > Parameter, and type:
//
//   Name|YYYY-MM-DD
//   Example:  Ski Trip|2026-12-28
//
// Want a time too?  Ski Trip|2026-12-28 09:00
// Want MULTIPLE countdowns? Separate them with a semicolon:
//   Christmas|2026-12-25 ; Ski Trip|2026-12-28 ; Discover Payoff|2026-12-31
//
// The soonest upcoming one becomes the big number. The rest list underneath.
// Leave Parameter BLANK to use the defaults below (Christmas / Ski Trip / Discover).

const DEFAULT_PARAMETER = "Christmas|2026-12-25 ; Ski Trip|2026-12-28 ; Discover Payoff|2026-12-31";
const WHITE = Color.white();
const FAINT = new Color("#ffffff", 0.82);
const ACCENT = new Color("#fbbf24", 1);

function parseEntries(raw) {
  const text = (raw && raw.trim()) ? raw.trim() : DEFAULT_PARAMETER;
  return text.split(";").map(part => {
    const bits = part.split("|").map(s => s.trim());
    let name, dateStr;
    if (bits.length >= 2) { name = bits[0]; dateStr = bits[1]; }
    else { name = "Countdown"; dateStr = bits[0]; }
    // Accept "2026-12-28", "2026-12-28 09:00", "2026-12-28T09:00"
    const normalized = dateStr.replace(" ", "T");
    const date = new Date(normalized.length === 10 ? normalized + "T00:00:00" : normalized);
    return { name, date };
  }).filter(e => e.name && !isNaN(e.date.getTime()));
}

function diffParts(target, now) {
  const ms = target.getTime() - now.getTime();
  const past = ms < 0;
  const abs = Math.abs(ms);
  const days = Math.floor(abs / 86400000);
  const hours = Math.floor((abs % 86400000) / 3600000);
  const mins = Math.floor((abs % 3600000) / 60000);
  return { past, days, hours, mins };
}

async function createWidget() {
  const w = new ListWidget();
  const grad = new LinearGradient();
  grad.locations = [0, 1];
  grad.colors = [new Color("#4c1d95"), new Color("#020617")];
  w.backgroundGradient = grad;
  w.setPadding(8, 12, 6, 12);
  w.refreshAfterDate = new Date(Date.now() + 30 * 60 * 1000);

  const now = new Date();
  const entries = parseEntries(args.widgetParameter);

  const header = w.addStack();
  header.layoutHorizontally(); header.centerAlignContent();
  const title = header.addText("COUNTDOWN");
  title.font = Font.boldSystemFont(11); title.textColor = ACCENT;
  header.addSpacer();
  const hint = header.addText("Edit via Parameter");
  hint.font = Font.systemFont(9); hint.textColor = FAINT;

  if (!entries.length) {
    w.addSpacer(6);
    const t = w.addText("Bad date format.\nUse:  Name|2026-12-28");
    t.font = Font.systemFont(12); t.textColor = WHITE;
    return w;
  }

  // Soonest upcoming first; past ones go last
  const sorted = [...entries].sort((a, b) => {
    const ap = a.date < now, bp = b.date < now;
    if (ap !== bp) return ap ? 1 : -1;
    return a.date - b.date;
  });
  const main = sorted[0];
  const d = diffParts(main.date, now);

  w.addSpacer(2);
  const mainRow = w.addStack();
  mainRow.layoutHorizontally(); mainRow.centerAlignContent();

  if (d.past && d.days === 0 && d.hours < 24) {
    const big = mainRow.addText("TODAY");
    big.font = Font.boldSystemFont(36); big.textColor = ACCENT;
  } else {
    const big = mainRow.addText(`${d.days}`);
    big.font = Font.systemFont(44); big.textColor = WHITE; big.minimumScaleFactor = 0.7;
    mainRow.addSpacer(4);
    const unit = mainRow.addText(d.past ? "days ago" : d.days === 1 ? "day to go" : "days to go");
    unit.font = Font.semiboldSystemFont(13); unit.textColor = FAINT;
  }

  mainRow.addSpacer();
  const right = mainRow.addStack(); right.layoutVertically();
  const nm = right.addText(main.name);
  nm.font = Font.boldSystemFont(14); nm.textColor = WHITE; nm.lineLimit = 1;
  nm.minimumScaleFactor = 0.8;
  const dt = right.addText(main.date.toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric", year: "numeric" }));
  dt.font = Font.systemFont(10); dt.textColor = FAINT; dt.lineLimit = 1;
  if (!d.past) {
    const hm = right.addText(`${d.hours}h ${d.mins}m left`);
    hm.font = Font.semiboldSystemFont(10); hm.textColor = ACCENT; hm.lineLimit = 1;
  }

  // Other countdowns as compact rows
  const others = sorted.slice(1, 4);
  if (others.length) {
    w.addSpacer(6);
    for (const e of others) {
      const p = diffParts(e.date, now);
      const row = w.addStack();
      row.layoutHorizontally(); row.centerAlignContent();
      const n = row.addText(e.name);
      n.font = Font.semiboldSystemFont(11); n.textColor = WHITE; n.lineLimit = 1;
      n.minimumScaleFactor = 0.8;
      row.addSpacer();
      const v = row.addText(p.past ? `${p.days}d ago` : p.days === 0 ? `${p.hours}h ${p.mins}m` : `${p.days} days`);
      v.font = Font.boldSystemFont(11); v.textColor = FAINT; v.lineLimit = 1;
      w.addSpacer(3);
    }
  } else {
    w.addSpacer(4);
    const foot = w.addText("Tip: add more with  ;  in the Parameter — Name|Date ; Name|Date");
    foot.font = Font.systemFont(9); foot.textColor = FAINT; foot.lineLimit = 2;
  }

  return w;
}

const widget = await createWidget();
if (config.runsInWidget) Script.setWidget(widget); else widget.presentMedium();
Script.complete();
