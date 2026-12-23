import { createServer } from "http";
import { readFileSync, existsSync } from "fs";
import { join, dirname, extname } from "path";
import { fileURLToPath } from "url";
import dotenv from "dotenv";
import { handleChatRequest, getSessionUser } from "./chat_backend.js";
import { shopPreview } from "./shop_preview.js";
import { handleBodyAnalysisRequest } from "./body_analysis_backend.js";
import { handleBodyStatsRequest } from "./body_stats_backend.js";
import { handleFoodLogRequest } from "./food_log_backend.js";
import { handleBodyReportsRequest } from "./body_reports_backend.js";
import { handleMovesDictionaryRequest } from "./moves_dictionary_backend.js";
import { handleSocialVideoRequest } from "./social_video_backend.js";
import { handleFavoritesMontageRequest } from "./favorites_montage_backend.js";
import { handleActivityLogRequest } from "./activity_log_backend.js";

dotenv.config();

const __dirname = dirname(fileURLToPath(import.meta.url));
const PORT = process.env.PORT || 3458;
// Changes every time this process starts (i.e. every deploy) -- pages poll
// this so a tab left open across a deploy can notice and reload itself
// instead of silently running whatever JS it happened to load with,
// possibly hours or days out of date, no matter how many fixes ship.
const BOOT_ID = String(Date.now());

process.on("unhandledRejection", (reason) => {
  console.error("[unhandledRejection]", reason instanceof Error ? reason.stack : reason);
});
process.on("uncaughtException", (err) => {
  console.error("[uncaughtException]", err?.stack ?? err);
});

const MIME = {
  ".html": "text/html; charset=utf-8",
  ".js":   "application/javascript; charset=utf-8",
  ".css":  "text/css; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".png":  "image/png",
  ".jpg":  "image/jpeg",
  ".jpeg": "image/jpeg",
  ".gif":  "image/gif",
  ".svg":  "image/svg+xml",
  ".ico":  "image/x-icon",
  ".mp4":  "video/mp4",
};

// App links (see the /go/ handler): the Apple Team ID and the SHA-256 of
// the certificate Google Play signs the Android app with (Play Console >
// App integrity > App signing), plus the upload key for builds installed
// straight from Android Studio/adb.
const APPLE_TEAM_ID = "4Q47PY6Q8Q";
const ANDROID_CERT_SHA256 = ["14:7C:3E:D1:2C:54:8F:6E:10:76:2D:17:64:06:63:38:DF:B0:6D:3B:37:D7:CA:30:92:40:23:06:02:FA:6E:83", "2D:77:E4:39:17:0C:EF:76:00:95:D4:00:71:29:88:96:AD:10:BD:CF:38:7A:5B:C9:B9:D8:3A:CB:AD:CF:E3:61"];
// /go/<name> targets: the page inside the app, and the website page for
// anyone opening the link without the app. The link's ?query is kept.
const CRM_CLICK_URL = "https://crm-app-production-eb8f.up.railway.app/api/email/click";
const GO_LINKS = {
  shop: { app: "/chat-app/shop.html", web: "https://www.pacificrimathletics.com/shop" },
  levels: { app: "/chat-app/levels.html", web: "https://www.pacificrimathletics.com" },
  chat: { app: "/", web: "https://www.pacificrimathletics.com" },
  // /go/protocol?s=holiday-training: a saved protocol in the app (added to
  // their protocol dropdown), else its website page (Lee, 2026-12-22).
  // No app on a phone -> its app store; on a computer -> the same page on the web app.
  protocol: { app: "/chat-app/training-protocol.html", web: "/chat-app/training-protocol.html", stores: true },
};

createServer(async (req, res) => {
  const url = new URL(req.url, `http://localhost:${PORT}`);

  if (url.pathname === "/api/app-boot-id") {
    res.writeHead(200, { "Content-Type": "application/json" });
    res.end(JSON.stringify({ bootId: BOOT_ID }));
    return;
  }

  // App links. A link like https://<this host>/go/shop?cat=equipment opens
  // the installed app (iOS universal link / Android App Link, verified by the
  // two /.well-known files below) and lands on that page inside it. Without
  // the app, the same link opens the matching website page in the browser.
  // Only /go/* is claimed, so every other link on this host stays in the
  // browser as before.
  if (url.pathname === "/.well-known/apple-app-site-association") {
    res.writeHead(200, { "Content-Type": "application/json", "Cache-Control": "max-age=3600" });
    res.end(JSON.stringify({ applinks: { apps: [], details: [{ appIDs: [`${APPLE_TEAM_ID}.com.pacificrimathleticsapp.app`], appID: `${APPLE_TEAM_ID}.com.pacificrimathleticsapp.app`, paths: ["/go/*"], components: [{ "/": "/go/*" }] }] } }));
    return;
  }
  if (url.pathname === "/.well-known/assetlinks.json") {
    res.writeHead(200, { "Content-Type": "application/json", "Cache-Control": "max-age=3600" });
    res.end(JSON.stringify([{ relation: ["delegate_permission/common.handle_all_urls"], target: { namespace: "android_app", package_name: "com.pacificrimathleticsapp.app", sha256_cert_fingerprints: ANDROID_CERT_SHA256 } }]));
    return;
  }
  const go = /^\/go\/([a-z-]+)\/?$/.exec(url.pathname);
  if (go && GO_LINKS[go[1]]) {
    const t = GO_LINKS[go[1]];
    // pm = the CRM email row id. CRM emails leave /go links unwrapped (iOS
    // won't open the app after a redirect), so this page reports the click
    // to the CRM itself and passes the contact id on to the website.
    const sp = new URLSearchParams(url.search);
    const pm = sp.get("pm") || ""; sp.delete("pm");
    const q = sp.toString() ? `?${sp}` : "";
    const app = JSON.stringify(t.app + q), web = JSON.stringify(t.web + q);
    const beacon = JSON.stringify(pm ? `${CRM_CLICK_URL}?beacon=1&m=${encodeURIComponent(pm)}&u=${encodeURIComponent(`https://${req.headers.host}${url.pathname}${q}`)}` : "");
    // Link-preview tags: a shared /go/shop?p=<handle> or ?dojo=elite shows that item's photo.
    const esc = (s) => String(s || "").replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;");
    const card = go[1] === "shop" ? await shopPreview(sp).catch(() => null) : null;
    const ogTitle = card ? card.title : "Pacific Rim Athletics";
    const og = `<meta property="og:site_name" content="Pacific Rim Athletics"><meta property="og:type" content="website"><meta property="og:title" content="${esc(ogTitle)}">`
      + (card && card.description ? `<meta property="og:description" content="${esc(card.description)}"><meta name="description" content="${esc(card.description)}">` : "")
      + (card && card.image ? `<meta property="og:image" content="${esc(card.image)}"><meta name="twitter:card" content="summary_large_image"><meta name="twitter:image" content="${esc(card.image)}">` : "");
    res.writeHead(200, { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store" });
    res.end(`<!DOCTYPE html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${esc(ogTitle)}</title>${og}<style>body{background:#000;margin:0}</style></head><body><script>var n=window.Capacitor&&window.Capacitor.isNativePlatform&&window.Capacitor.isNativePlatform(),b=${beacon},done=false;function go(cid){if(done)return;done=true;var w=${web};${t.stores ? `var ua=navigator.userAgent;if(/iPhone|iPad|iPod/.test(ua))w="https://apps.apple.com/us/app/pacific-rim-athletics-app/id6799860403";else if(/Android/.test(ua))w="https://play.google.com/store/apps/details?id=com.pacificrimathleticsapp.app";` : ""}if(cid)w+=(w.indexOf("?")<0?"?":"&")+"crm_cid="+encodeURIComponent(cid);location.replace(n?${app}:w);}if(b){setTimeout(go,1500);fetch(b).then(function(r){return r.json()}).then(function(j){go(j&&j.cid)}).catch(function(){go()});}else go();</script></body></html>`);
    return;
  }

  if (await handleChatRequest(req, res, url)) return;
  if (await handleBodyAnalysisRequest(req, res, url)) return;
  if (await handleBodyStatsRequest(req, res, url)) return;
  if (await handleFoodLogRequest(req, res, url)) return;
  if (await handleBodyReportsRequest(req, res, url)) return;
  if (await handleMovesDictionaryRequest(req, res, url)) return;
  if (await handleSocialVideoRequest(req, res, url)) return;
  if (await handleFavoritesMontageRequest(req, res, url)) return;
  if (await handleActivityLogRequest(req, res, url)) return;

  // Serve static files — strip /chat-app/ prefix if present
  let pathname = url.pathname.replace(/^\/chat-app\//, "/");
  // Root used to always serve login.html and rely on its own JS to notice
  // an existing session and redirect -- that fetch only starts once the
  // login page has already painted, so every launch of the (session-
  // cookie-carrying) Capacitor app flashed the login screen before landing
  // on chat.html. Deciding here means the right page is the FIRST thing
  // that ever paints.
  const rootUser = pathname === "/" ? getSessionUser(req) : null;
  // Handstand Protocol trainees land on their protocol, not the chat.
  if (rootUser?.role === "trainee") {
    // launch=1: a plain app open, so the Videos feed may open (chat-header.js).
    res.writeHead(302, { Location: `/chat-app/training-protocol.html?userId=${encodeURIComponent(rootUser.id)}&launch=1` });
    res.end();
    return;
  }
  const rootPage = pathname === "/" ? (rootUser ? "chat.html" : "login.html") : null;
  let filePath = join(__dirname, rootPage || pathname);
  if (!existsSync(filePath)) {
    res.writeHead(404); res.end("Not found"); return;
  }
  const ext = extname(filePath);
  const mime = MIME[ext] || "application/octet-stream";
  // No Cache-Control here meant no explicit signal either way — WKWebView's
  // NSURLCache was heuristically caching html/js/css across app relaunches,
  // so a Railway deploy wouldn't actually reach the phone until the OS
  // evicted the cache on its own schedule, no matter how many times the app
  // itself was force-quit and reopened.
  const noCacheExts = [".html", ".js", ".css"];
  // vendor/ files carry their version in the name, so they can be kept for good.
  if (pathname.startsWith("/vendor/")) res.setHeader("Cache-Control", "public, max-age=31536000, immutable");
  else if (noCacheExts.includes(ext)) res.setHeader("Cache-Control", "no-store");
  // previews/<id>.mp4 (pra-video.js): Safari only plays a video it can fetch in parts.
  if (ext === ".mp4") {
    const buf = readFileSync(filePath), m = /^bytes=(\d*)-(\d*)$/.exec(req.headers.range || "");
    const head = { "Content-Type": mime, "Accept-Ranges": "bytes", "Cache-Control": "public, max-age=604800" };
    if (!m || (!m[1] && !m[2])) { res.writeHead(200, { ...head, "Content-Length": buf.length }); res.end(req.method === "HEAD" ? undefined : buf); return; }
    const from = m[1] ? +m[1] : Math.max(0, buf.length - +m[2]), to = m[1] && m[2] ? Math.min(+m[2], buf.length - 1) : buf.length - 1;
    if (from > to) { res.writeHead(416, { "Content-Range": `bytes */${buf.length}` }); res.end(); return; }
    res.writeHead(206, { ...head, "Content-Range": `bytes ${from}-${to}/${buf.length}`, "Content-Length": to - from + 1 }); res.end(req.method === "HEAD" ? undefined : buf.subarray(from, to + 1)); return;
  }
  res.writeHead(200, { "Content-Type": mime });
  res.end(ext === ".html" ? withIconLinks(readFileSync(filePath)) : readFileSync(filePath));
}).listen(PORT, () => console.log(`Server running on port ${PORT}`));

// Every HTML page names the tab icon explicitly, with a version. Pages that
// relied on Chrome finding /favicon.ico by itself kept showing the blank
// globe after the icon was added: Chrome had cached "no icon" and a plain
// refresh doesn't make it look again. Bump ?v= when the icon changes.
const ICON_LINKS = '<link rel="icon" type="image/svg+xml" href="/favicon.svg?v=2"><link rel="icon" href="/favicon.ico?v=2" sizes="any">';
function withIconLinks(buf) {
  const s = buf.toString("utf8");
  if (/rel=["']?(shortcut )?icon/i.test(s)) return buf;
  const m = /<head[^>]*>/i.exec(s);
  if (!m) return buf;
  const at = m.index + m[0].length;
  return Buffer.from(s.slice(0, at) + ICON_LINKS + s.slice(at));
}
