// NBATonight — Scriptable widget
// Tonight's NBA games, tip times (ET), live/final scores. ESPN free feed, no key.
// Medium widget. Refresh request: 10 min. Tap (Run Script) to force refresh.

const WHITE = Color.white();
const FAINT = new Color("#ffffff", 0.8);
const ACCENT = new Color("#f97316", 1);
const LIVE = new Color("#4ade80", 1);
const MAX_GAMES = 5;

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
  grad.colors = [new Color("#431407"), new Color("#111827")];
  w.backgroundGradient = grad;
  w.setPadding(8, 12, 6, 12);
  w.refreshAfterDate = new Date(Date.now() + 10 * 60 * 1000);

  const header = w.addStack();
  header.layoutHorizontally(); header.centerAlignContent();
  addSymbol(header, "basketball.fill", 12, ACCENT);
  header.addSpacer(4);
  const title = header.addText("NBA Tonight");
  title.font = Font.boldSystemFont(13); title.textColor = WHITE;
  header.addSpacer();
  const dstr = new Date().toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric" });
  const dt = header.addText(dstr);
  dt.font = Font.semiboldSystemFont(10); dt.textColor = FAINT;

  w.addSpacer(4);

  let games = [];
  let errorMsg = null;
  try {
    const req = new Request("https://site.api.espn.com/apis/site/v2/sports/basketball/nba/scoreboard");
    req.timeoutInterval = 20;
    const json = await req.loadJSON();
    const events = json.events || [];
    games = events.map(ev => {
      const comp = (ev.competitions || [])[0] || {};
      const teams = comp.competitors || [];
      const home = teams.find(t => t.homeAway === "home") || teams[0] || {};
      const away = teams.find(t => t.homeAway === "away") || teams[1] || {};
      const statusType = ev.status?.type || {};
      const state = statusType.state || "pre"; // pre | in | post
      let detail = statusType.shortDetail || statusType.detail || "";
      if (state === "pre") {
        const d = new Date(ev.date);
        detail = d.toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" }) + " ET";
      }
      return {
        awayAbbr: away.team?.abbreviation || "—",
        homeAbbr: home.team?.abbreviation || "—",
        awayScore: away.score ?? "",
        homeScore: home.score ?? "",
        awayWin: away.winner === true,
        homeWin: home.winner === true,
        state, detail,
        sort: state === "in" ? 0 : state === "pre" ? 1 : 2,
      };
    }).sort((a, b) => a.sort - b.sort).slice(0, MAX_GAMES);
  } catch (e) {
    errorMsg = "Couldn't load scores. Tap to retry.";
  }

  if (errorMsg) {
    const t = w.addText(errorMsg);
    t.font = Font.systemFont(11); t.textColor = FAINT;
  } else if (!games.length) {
    const t = w.addText("No NBA games scheduled today.");
    t.font = Font.systemFont(12); t.textColor = FAINT;
  } else {
    for (const g of games) {
      const row = w.addStack();
      row.layoutHorizontally(); row.centerAlignContent();

      const matchup = row.addText(`${g.awayAbbr}  @  ${g.homeAbbr}`);
      matchup.font = Font.boldSystemFont(12); matchup.textColor = WHITE; matchup.lineLimit = 1;

      row.addSpacer(8);

      if (g.state !== "pre") {
        const score = row.addText(`${g.awayScore} — ${g.homeScore}`);
        score.font = Font.boldSystemFont(12);
        score.textColor = g.state === "in" ? LIVE : WHITE;
        score.lineLimit = 1;
      }

      row.addSpacer();
      const st = row.addText(g.detail);
      st.font = Font.semiboldSystemFont(10);
      st.textColor = g.state === "in" ? LIVE : FAINT;
      st.lineLimit = 1;
      st.minimumScaleFactor = 0.7;
      w.addSpacer(4);
    }
    const foot = w.addText("Away @ Home • Scores from ESPN");
    foot.font = Font.systemFont(9); foot.textColor = FAINT;
  }
  return w;
}

const widget = await createWidget();
if (config.runsInWidget) Script.setWidget(widget); else widget.presentMedium();
Script.complete();
