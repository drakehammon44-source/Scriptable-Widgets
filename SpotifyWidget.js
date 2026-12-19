// SpotifyWidget — INTERACTIVE Scriptable widget (Medium)
// Real working buttons on your Home Screen: Prev / Play-Pause / Next.
// Uses Scriptable 1.8 interactive widget buttons (iOS 17+):
// tapping a button re-runs this script inside the widget with
// args.widgetAction.id set, the script calls Spotify, then the widget reloads
// showing the new track. Album art, track/artist, progress bar, device name.
//
// *** ONE-TIME SETUP (Spotify locks playback control behind its API) ***
// Playback control requires Spotify Premium + a free Spotify Developer app.
// This script walks you through it — no tokens ever go in the code,
// everything is stored in your iPhone Keychain by Scriptable.
//
//  1. Go to developer.spotify.com/dashboard > Create app
//     Name: anything (e.g. DrakeWidget). Description: anything.
//     Redirect URI (must match EXACTLY):  http://127.0.0.1:8888/callback
//     Check "Web API" > Save. Open the app > Settings to see Client ID + Secret.
//  2. Add this widget's script in Scriptable, then RUN IT INSIDE THE APP.
//     Run #1: it asks for Client ID and Client Secret (saved to Keychain),
//             then opens Spotify's authorize page — log in and Agree.
//             The browser will land on a page that FAILS to load. That's
//             expected — copy the long "code=" value from the address bar.
//  3. RUN THE SCRIPT IN THE APP AGAIN.
//     Run #2: paste that code when asked. It exchanges it for a refresh
//             token, saves it, and you're done forever (well — Spotify
//             expires refresh tokens after ~6 months; just redo Run #2 flow
//             if it ever stops working, the script will tell you).
//  4. Add a Medium Scriptable widget, pick this script,
//     When Interacting: Run Script. Play something in Spotify, then use
//     the buttons right on your Home Screen.

const REDIRECT_URI = "http://127.0.0.1:8888/callback";
const SCOPES = "user-read-currently-playing user-read-playback-state user-modify-playback-state";
const WHITE = Color.white();
const FAINT = new Color("#ffffff", 0.82);
const GREEN = new Color("#1ed760", 1);
const CARD_BG = new Color("#ffffff", 0.14);

// ---------- Keychain ----------
const KC = {
  id: "spotify_widget_client_id",
  secret: "spotify_widget_client_secret",
  refresh: "spotify_widget_refresh_token",
};
function kcGet(k) { try { return Keychain.contains(k) ? Keychain.get(k) : null; } catch (e) { return null; } }
function kcSet(k, v) { try { Keychain.set(k, v); } catch (e) {} }

// ---------- Spotify API ----------
function basicAuth(id, secret) {
  return "Basic " + Data.fromString(`${id}:${secret}`).toBase64String();
}

async function exchangeCode(id, secret, code) {
  const req = new Request("https://accounts.spotify.com/api/token");
  req.method = "POST";
  req.headers = {
    "Authorization": basicAuth(id, secret),
    "Content-Type": "application/x-www-form-urlencoded",
  };
  req.body = `grant_type=authorization_code&code=${encodeURIComponent(code)}&redirect_uri=${encodeURIComponent(REDIRECT_URI)}`;
  const json = await req.loadJSON();
  if (!json.refresh_token) throw new Error("No refresh token in response: " + JSON.stringify(json).slice(0, 200));
  return json.refresh_token;
}

async function getAccessToken(id, secret, refresh) {
  const req = new Request("https://accounts.spotify.com/api/token");
  req.method = "POST";
  req.headers = {
    "Authorization": basicAuth(id, secret),
    "Content-Type": "application/x-www-form-urlencoded",
  };
  req.body = `grant_type=refresh_token&refresh_token=${encodeURIComponent(refresh)}`;
  const json = await req.loadJSON();
  if (!json.access_token) throw new Error("Token refresh failed — redo the in-app setup (refresh tokens expire).");
  return json.access_token;
}

async function api(token, method, path) {
  const req = new Request("https://api.spotify.com/v1" + path);
  req.method = method;
  req.headers = { "Authorization": "Bearer " + token };
  req.timeoutInterval = 15;
  const text = await req.loadString();
  if (req.response.statusCode >= 400) {
    throw new Error(`Spotify ${req.response.statusCode} on ${path}`);
  }
  try { return text ? JSON.parse(text) : null; } catch (e) { return null; }
}

async function handleAction(token) {
  const actionId = (typeof args !== "undefined" && args.widgetAction && args.widgetAction.id) || null;
  if (!actionId) return;
  try {
    if (actionId === "next") {
      await api(token, "POST", "/me/player/next");
    } else if (actionId === "prev") {
      await api(token, "POST", "/me/player/previous");
    } else if (actionId === "playpause") {
      const state = await api(token, "GET", "/me/player");
      if (state && state.is_playing) await api(token, "PUT", "/me/player/pause");
      else await api(token, "PUT", "/me/player/play");
    }
    // Give Spotify a beat to actually switch before we re-render
    const until = Date.now() + 700;
    while (Date.now() < until) {}
  } catch (e) {
    // If the action fails (e.g. no active device), still render — the
    // render below will show the real state / a helpful message.
  }
}

// ---------- In-app setup flow ----------
async function runSetup() {
  let id = kcGet(KC.id), secret = kcGet(KC.secret), refresh = kcGet(KC.refresh);

  if (!id || !secret) {
    const a = new Alert();
    a.title = "Spotify Widget Setup (1 of 2)";
    a.message = "Paste your Spotify Developer app's Client ID and Client Secret. They are saved to your Keychain only — never in this code.";
    a.addTextField("Client ID");
    a.addSecureTextField("Client Secret");
    a.addAction("Save & Open Spotify Login");
    a.addCancelAction("Cancel");
    const idx = await a.presentAlert();
    if (idx === -1) return "Setup cancelled.";
    id = (a.textFieldValue(0) || "").trim();
    secret = (a.textFieldValue(1) || "").trim();
    if (!id || !secret) return "Client ID / Secret were empty — run again to retry.";
    kcSet(KC.id, id); kcSet(KC.secret, secret);

    const authUrl = "https://accounts.spotify.com/authorize" +
      `?client_id=${encodeURIComponent(id)}&response_type=code` +
      `&redirect_uri=${encodeURIComponent(REDIRECT_URI)}` +
      `&scope=${encodeURIComponent(SCOPES)}&show_dialog=true`;
    await Safari.open(authUrl);
    return "Spotify login opened in Safari.\n\nLog in and Agree. The next page will FAIL to load — that's normal. Copy the long code= value from the address bar, then RUN THIS SCRIPT AGAIN and paste it.";
  }

  if (!refresh) {
    const a = new Alert();
    a.title = "Spotify Widget Setup (2 of 2)";
    a.message = "Paste the code= value from the Safari address bar after you approved access.";
    a.addTextField("Authorization code");
    a.addAction("Connect");
    a.addCancelAction("Cancel");
    const idx = await a.presentAlert();
    if (idx === -1) return "Setup cancelled — run again when you have the code.";
    const code = (a.textFieldValue(0) || "").trim();
    if (!code) return "No code pasted — run again to retry.";
    try {
      refresh = await exchangeCode(id, secret, code);
      kcSet(KC.refresh, refresh);
      return "Connected. Now add a Medium Scriptable widget, pick this script, set When Interacting to Run Script, and play something in Spotify.";
    } catch (e) {
      return "Code exchange failed (codes expire in ~1 minute and are single-use). Run the script in the app, re-do the Safari login for a fresh code, and try again.\n\n" + e.message;
    }
  }

  return null; // fully set up
}

// ---------- Widget ----------
function fmtMs(ms) {
  const s = Math.floor((ms || 0) / 1000);
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
}

async function createWidget() {
  const w = new ListWidget();
  const grad = new LinearGradient();
  grad.locations = [0, 1];
  grad.colors = [new Color("#14532d"), new Color("#020617")];
  w.backgroundGradient = grad;
  w.setPadding(8, 12, 6, 12);
  w.refreshAfterDate = new Date(Date.now() + 60 * 1000);

  const id = kcGet(KC.id), secret = kcGet(KC.secret), refresh = kcGet(KC.refresh);
  if (!id || !secret || !refresh) {
    const t = w.addText("Spotify setup needed");
    t.font = Font.boldSystemFont(14); t.textColor = WHITE;
    const m = w.addText("Open this script inside the Scriptable app and run it — it walks you through a one-time Spotify login. No tokens go in the code.");
    m.font = Font.systemFont(11); m.textColor = FAINT;
    return w;
  }

  let token;
  try {
    token = await getAccessToken(id, secret, refresh);
  } catch (e) {
    const t = w.addText("Spotify login expired");
    t.font = Font.boldSystemFont(14); t.textColor = WHITE;
    const m = w.addText("Run this script inside the Scriptable app to reconnect (refresh tokens expire after ~6 months).");
    m.font = Font.systemFont(11); m.textColor = FAINT;
    return w;
  }

  await handleAction(token);

  // Current state
  let now = null, player = null;
  try { now = await api(token, "GET", "/me/player/currently-playing"); } catch (e) {}
  try { player = await api(token, "GET", "/me/player"); } catch (e) {}

  const item = now && now.item ? now.item : null;
  const isPlaying = player ? !!player.is_playing : !!(now && now.is_playing);

  // Header
  const header = w.addStack();
  header.layoutHorizontally(); header.centerAlignContent();
  const ht = header.addText("SPOTIFY");
  ht.font = Font.boldSystemFont(11); ht.textColor = GREEN;
  header.addSpacer();
  const deviceName = player && player.device ? player.device.name : null;
  const dt = header.addText(deviceName ? `Playing on ${deviceName}` : isPlaying ? "Now Playing" : "Paused / Idle");
  dt.font = Font.semiboldSystemFont(9); dt.textColor = FAINT; dt.lineLimit = 1;
  dt.minimumScaleFactor = 0.7;

  w.addSpacer(4);

  if (!item) {
    const t = w.addText("Nothing is playing right now.");
    t.font = Font.boldSystemFont(14); t.textColor = WHITE;
    const m = w.addText("Open Spotify, play something, then tap a button below — Play will resume on your last device if it's still active.");
    m.font = Font.systemFont(11); m.textColor = FAINT;
  } else {
    if (item.external_urls && item.external_urls.spotify) w.url = item.external_urls.spotify;

    const main = w.addStack();
    main.layoutHorizontally(); main.centerAlignContent();

    // Album art
    try {
      const images = (item.album && item.album.images) || [];
      if (images.length) {
        const artReq = new Request(images[images.length > 1 ? 1 : 0].url);
        const art = await artReq.loadImage();
        const img = main.addImage(art);
        img.imageSize = new Size(58, 58);
        img.cornerRadius = 8;
        main.addSpacer(10);
      }
    } catch (e) {}

    const info = main.addStack(); info.layoutVertically();
    const track = info.addText(item.name || "Unknown track");
    track.font = Font.boldSystemFont(15); track.textColor = WHITE; track.lineLimit = 1;
    track.minimumScaleFactor = 0.75;
    const artists = (item.artists || []).map(a => a.name).join(", ");
    const artist = info.addText(artists);
    artist.font = Font.systemFont(12); artist.textColor = FAINT; artist.lineLimit = 1;
    artist.minimumScaleFactor = 0.75;
    const album = info.addText(item.album ? item.album.name : "");
    album.font = Font.systemFont(10); album.textColor = FAINT; album.lineLimit = 1;
    album.minimumScaleFactor = 0.75;

    // Progress bar (stacked widths) + times
    const progress = now.progress_ms || 0;
    const duration = item.duration_ms || 1;
    const frac = Math.max(0, Math.min(1, progress / duration));
    info.addSpacer(4);
    const barOuter = info.addStack();
    barOuter.layoutHorizontally();
    barOuter.size = new Size(205, 5);
    barOuter.backgroundColor = new Color("#ffffff", 0.25);
    barOuter.cornerRadius = 2.5;
    const fillWidth = Math.max(5, Math.round(205 * frac));
    const fill = barOuter.addStack();
    fill.size = new Size(fillWidth, 5);
    fill.backgroundColor = GREEN;
    fill.cornerRadius = 2.5;
    const times = info.addText(`${fmtMs(progress)} / ${fmtMs(duration)}`);
    times.font = Font.systemFont(9); times.textColor = FAINT;
  }

  w.addSpacer(6);

  // Interactive controls — Scriptable 1.8 buttons, widget context only works
  // on iOS 17+ with When Interacting = Run Script.
  const controls = w.addStack();
  controls.layoutHorizontally();
  controls.centerAlignContent();
  controls.spacing = 8;
  try {
    const prevBtn = controls.addButton("⏮  Prev", { id: "prev" });
    prevBtn.backgroundColor = CARD_BG; prevBtn.cornerRadius = 10;
    const playBtn = controls.addButton(isPlaying ? "⏸  Pause" : "▶  Play", { id: "playpause" });
    playBtn.backgroundColor = GREEN; playBtn.cornerRadius = 10;
    const nextBtn = controls.addButton("⏭  Next", { id: "next" });
    nextBtn.backgroundColor = CARD_BG; nextBtn.cornerRadius = 10;
  } catch (e) {
    const fb = controls.addText("Buttons need Scriptable 1.8+ and iOS 17+. Tap the widget to open Spotify.");
    fb.font = Font.systemFont(10); fb.textColor = FAINT;
    if (item && item.external_urls && item.external_urls.spotify) w.url = item.external_urls.spotify;
    else w.url = "spotify://";
  }

  return w;
}

// ---------- Entry ----------
if (config.runsInApp) {
  const setupMsg = await runSetup();
  if (setupMsg) {
    const a = new Alert();
    a.title = "Spotify Widget";
    a.message = setupMsg;
    a.addAction("OK");
    await a.presentAlert();
    Script.complete();
  } else {
    const widget = await createWidget();
    await widget.presentMedium();
    Script.complete();
  }
} else {
  const widget = await createWidget();
  Script.setWidget(widget);
  Script.complete();
}
