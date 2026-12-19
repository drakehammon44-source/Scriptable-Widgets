// NBATonight v2 — Scriptable widget (SIZE-ADAPTIVE: Small + Medium)
// V1 was laid out for Medium only. In a Small slot the team names truncated
// ("POR @ I..."), the date wrapped to two lines, and the footer wrapped.
// V2 detects the widget size and lays out for it:
//  • SMALL: compact rows — "POR @ IND" + right-aligned time/score,
//    ":00" dropped ("7 PM" not "7:00 PM"), date as "Thu 12/17" on ONE line,
//    max 4 games + a "+N more" line, single-line footer.
//  • MEDIUM: same compact styling, up to 6 games, slightly larger type.
// Live games sort first and show score + period in green.
// Paste OVER your existing NBATonight script so settings stay the same.

const WHITE = Color.white();
const FAINT = new Color("#ffffff", 0.78);
const ACCENT = new Color("#f97316", 1);
const LIVE = new Color("#4ade80", 1);

function addSymbol(stack, name, size, tint) {
  const sym = SFSymbol.named(name);
  if (!sym) return;
  sym.applyFont(Font.systemFont(size));
  const img = stack.addImage(sym.image);
  img.imageSize = new Size(size, size);
  img.tintColor = tint || WHITE;
  img.centerAlignImage();
}

function tipTime(iso) {
  const d = new Date(iso);
  let t = d.toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" });
  t = t.replace(":00 ", " "); // "7:00 PM" -> "7 PM"
  return t + " ET";
}

async function createWidget() {
  const family = config.widgetFamily || "medium";
  const isSmall = family === "small";
  const maxGames = isSmall ? 4 : 6;

  const w = new ListWidget();
  const grad = new LinearGradient();
  grad.locations = [0, 1];
  grad.colors = [new Color("#431407"), new Color("#0b1120")];
  w.backgroundGradient = grad;
  w.setPadding(isSmall ? 10 : 8, isSmall ? 11 : 12, isSmall ? 8 : 6, isSmall ? 11 : 12);
  w.refreshAfterDate = new Date(Date.now() + 10 * 60 * 1000);

  // Header — compact, everything on one line
  const header = w.addStack();
  header.layoutHorizontally(); header.centerAlignContent();
  addSymbol(header, "basketball.fill", isSmall ? 13 : 12, ACCENT);
  header.addSpacer(4);
  const title = header.addText(isSmall ? "NBA" : "NBA Tonight");
  title.font = Font.boldSystemFont(isSmall ? 14 : 13); title.textColor = WHITE; title.lineLimit = 1;
  header.addSpacer();
  const df = new DateFormatter();
  df.dateFormat = "EEE M/d";
  const dt = header.addText(df.string(new Date()));
  dt.font = Font.semiboldSystemFont(isSmall ? 10 : 10); dt.textColor = FAINT; dt.lineLimit = 1;

  w.addSpacer(isSmall ? 7 : 4);

  let games = [];
  let totalGames = 0;
  let errorMsg = null;
  try {
    const req = new Request("https://site.api.espn.com/apis/site/v2/sports/basketball/nba/scoreboard");
    req.timeoutInterval = 20;
    const json = await req.loadJSON();
    const events = json.events || [];
    totalGames = events.length;
    games = events.map(ev => {
      const comp = (ev.competitions || [])[0] || {};
      const teams = comp.competitors || [];
      const home = teams.find(t => t.homeAway === "home") || teams[0] || {};
      const away = teams.find(t => t.homeAway === "away") || teams[1] || {};
      const statusType = (ev.status && ev.status.type) || {};
      const state = statusType.state || "pre"; // pre | in | post
      let detail = statusType.shortDetail || statusType.detail || "";
      if (state === "pre") detail = tipTime(ev.date);
      return {
        awayAbbr: (away.team && away.team.abbreviation) || "—",
        homeAbbr: (home.team && home.team.abbreviation) || "—",
        awayScore: away.score != null ? away.score : "",
        homeScore: home.score != null ? home.score : "",
        state, detail,
        sort: state === "in" ? 0 : state === "pre" ? 1 : 2,
      };
    }).sort((a, b) => a.sort - b.sort).slice(0, maxGames);
  } catch (e) {
    errorMsg = "Couldn't load scores. Tap to retry.";
  }

  if (errorMsg) {
    const t = w.addText(errorMsg);
    t.font = Font.systemFont(11); t.textColor = FAINT;
    return w;
  }
  if (!games.length) {
    const t = w.addText("No NBA games today.");
    t.font = Font.systemFont(12); t.textColor = FAINT;
    return w;
  }

  for (const g of games) {
    const row = w.addStack();
    row.layoutHorizontally(); row.centerAlignContent();

    const matchup = row.addText(`${g.awayAbbr} @ ${g.homeAbbr}`);
    matchup.font = Font.boldSystemFont(isSmall ? 13 : 12.5);
    matchup.textColor = WHITE; matchup.lineLimit = 1;
    matchup.minimumScaleFactor = 0.85;

    row.addSpacer();

    let rightText, rightColor;
    if (g.state === "pre") {
      rightText = g.detail; rightColor = FAINT;
    } else if (g.state === "in") {
      // detail looks like "Q4 2:31" / "Halftime" — compress to "Q4"
      const period = (g.detail || "").split(" ")[0];
      rightText = `${g.awayScore}–${g.homeScore} ${period}`.trim();
      rightColor = LIVE;
    } else {
      rightText = `F ${g.awayScore}–${g.homeScore}`;
      rightColor = FAINT;
    }
    const st = row.addText(rightText);
    st.font = Font.boldSystemFont(isSmall ? 11 : 11.5);
    st.textColor = rightColor; st.lineLimit = 1;
    st.minimumScaleFactor = 0.8;

    w.addSpacer(isSmall ? 6 : 4);
  }

  // Footer — single line, never wraps
  const extra = totalGames - games.length;
  const foot = w.addText(extra > 0 ? `+${extra} more • ESPN` : "Scores • ESPN");
  foot.font = Font.systemFont(isSmall ? 9 : 9); foot.textColor = FAINT; foot.lineLimit = 1;

  return w;
}

const widget = await createWidget();
if (config.runsInWidget) Script.setWidget(widget); else widget.presentMedium();
Script.complete();
