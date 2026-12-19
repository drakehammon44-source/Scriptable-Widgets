// CountdownHUD v2 — Scriptable widget
// *** CHANGE THE DATE WITHOUT TOUCHING CODE ***
// Long-press the widget > Edit Widget > Parameter, and type:
//
//   Name|2026-12-28          (also works: Name|12/28/2026 or Name|Dec 28, 2026)
//
// Want a time too?  Ski Trip|2026-12-28 09:00
// Want MULTIPLE countdowns? Separate them with a semicolon:
//   Christmas|2026-12-25 ; Ski Trip|2026-12-28 ; Discover Payoff|2026-12-31
//
// The soonest upcoming one becomes the big number. Up to 3 more list underneath
// (4 total visible — that's what fits a Medium widget without clipping).
// Leave Parameter BLANK to use the defaults below (Christmas / Ski Trip / Discover).
//
// v2 fix: counts CALENDAR days, so on Dec 17 Christmas correctly reads
// "8 days to go" instead of 7 (v1 counted full 24-hour blocks to midnight).

const DEFAULT_PARAMETER = "Christmas|2026-12-25 ; Ski Trip|2026-12-28 ; Discover Payoff|2026-12-31";
const WHITE = Color.white();
const FAINT = new Color("#ffffff", 0.82);
const ACCENT = new Color("#fbbf24", 1);

function parseDate(raw) {
  const s = (raw || "").trim();
  if (!s) return null;
  // ISO: 2026-12-28 or 2026-12-28 09:00 or 2026-12-28T09:00
  let m = s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})(?:[ T](\d{1,2}):(\d{2}))?$/);
  if (m) return { date: new Date(+m[1], +m[2] - 1, +m[3], +(m[4] || 0), +(m[5] || 0)), hasTime: !!m[4] };
  // US: 12/28/2026 or 12/28/2026 09:00
  m = s.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})(?:[ T](\d{1,2}):(\d{2}))?$/);
  if (m) return { date: new Date(+m[3], +m[1] - 1, +m[2], +(m[4] || 0), +(m[5] || 0)), hasTime: !!m[4] };
  // Written: Dec 28, 2026 (let JS parse it)
  const d = new Date(s);
  if (!isNaN(d.getTime())) return { date: d, hasTime: /\d{1,2}:\d{2}/.test(s) };
  return null;
}

function parseEntries(raw) {
  const text = (raw && raw.trim()) ? raw.trim() : DEFAULT_PARAMETER;
  return text.split(";").map(part => {
    const bits = part.split("|").map(s => s.trim());
    let name, dateStr;
    if (bits.length >= 2) { name = bits[0]; dateStr = bits.slice(1).join("|"); }
    else { name = "Countdown"; dateStr = bits[0]; }
    const parsed = parseDate(dateStr);
    return parsed ? { name, date: parsed.date, hasTime: parsed.hasTime } : null;
  }).filter(e => e && e.name);
}

function diffParts(target, now) {
  const midnight = d => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
  const calDays = Math.round((midnight(target) - midnight(now)) / 86400000);
  const exactMs = target.getTime() - now.getTime();
  const abs = Math.abs(exactMs);
  return {
    past: calDays < 0,
    today: calDays === 0,
    days: Math.abs(calDays),
    hours: Math.floor((abs % 86400000) / 3600000),
    mins: Math.floor((abs % 3600000) / 60000),
    exactFuture: exactMs > 0,
  };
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
    const t = w.addText("Bad date format.\nUse:  Name|2026-12-28  or  Name|12/28/2026");
    t.font = Font.systemFont(12); t.textColor = WHITE;
    return w;
  }

  // Soonest upcoming first; past ones go last
  const sorted = [...entries].sort((a, b) => {
    const ap = a.date < now && !diffParts(a.date, now).today;
    const bp = b.date < now && !diffParts(b.date, now).today;
    if (ap !== bp) return ap ? 1 : -1;
    return a.date - b.date;
  });
  const main = sorted[0];
  const d = diffParts(main.date, now);

  w.addSpacer(2);
  const mainRow = w.addStack();
  mainRow.layoutHorizontally(); mainRow.centerAlignContent();

  if (d.today) {
    const big = mainRow.addText("TODAY");
    big.font = Font.boldSystemFont(36); big.textColor = ACCENT;
  } else {
    const big = mainRow.addText(`${d.days}`);
    big.font = Font.systemFont(44); big.textColor = WHITE; big.minimumScaleFactor = 0.7;
    mainRow.addSpacer(4);
    const unit = mainRow.addText(d.past ? (d.days === 1 ? "day ago" : "days ago") : d.days === 1 ? "day to go" : "days to go");
    unit.font = Font.semiboldSystemFont(13); unit.textColor = FAINT;
  }

  mainRow.addSpacer();
  const right = mainRow.addStack(); right.layoutVertically();
  const nm = right.addText(main.name);
  nm.font = Font.boldSystemFont(14); nm.textColor = WHITE; nm.lineLimit = 1;
  nm.minimumScaleFactor = 0.8;
  const dt = right.addText(main.date.toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric", year: "numeric" }));
  dt.font = Font.systemFont(10); dt.textColor = FAINT; dt.lineLimit = 1;
  if (main.hasTime && d.exactFuture) {
    const hm = right.addText(`at ${main.date.toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" })}`);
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
      const v = row.addText(p.today ? "TODAY" : p.past ? `${p.days}d ago` : p.days === 1 ? "1 day" : `${p.days} days`);
      v.font = Font.boldSystemFont(11); v.textColor = p.today ? ACCENT : FAINT; v.lineLimit = 1;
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
