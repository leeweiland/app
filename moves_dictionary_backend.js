// moves_dictionary_backend.js — "Powerbatics Training Videos", a searchable
// move library. The video LIST is live: every request re-derives it from
// whichever Drive folder is currently configured (Admin panel > Chat
// Configuration > Powerbatics Videos Drive Folder ID, stored in
// chat_admin_config.json alongside chat_backend.js's other settings) —
// changing that folder changes what shows here immediately, no separate
// resync step. moves_dictionary.json is now pure enrichment data: any
// curated entry whose driveFileId still appears in the live folder gets its
// hand-written name/description/category/tags; anything else in the folder
// still shows up, just with reasonable name-from-filename defaults, so a
// newly added clip isn't invisible while waiting to be described by hand.
// A curated entry whose file is no longer in the current folder simply
// doesn't appear — the folder, not the JSON, is the source of truth for
// which videos exist right now.

import { readFileSync, writeFileSync, existsSync } from "fs";
import { join, dirname } from "path";
import { fileURLToPath } from "url";
import { request as httpsRequest } from "https";
import { gzipSync, gunzipSync } from "zlib";
import { timingSafeEqual } from "crypto";
import { getAllYouTube, YT_BRANDS } from "./content_library.js";

const __dirname = dirname(fileURLToPath(import.meta.url));
const DICT_FILE = "moves_dictionary.json";
const CONFIG_FILE = "chat_admin_config.json";
const DATA_DIR = process.env.RAILWAY_VOLUME_MOUNT_PATH || __dirname;
const DEFAULT_FOLDER_ID = "1Es9fbvFRx7EuFiZu9t-X8pmZXGigf_wX";

function readJson(file, fallback) {
  const p = join(__dirname, file);
  try { return existsSync(p) ? JSON.parse(readFileSync(p, "utf8")) : fallback; } catch { return fallback; }
}
function writeJson(file, data) {
  writeFileSync(join(__dirname, file), JSON.stringify(data, null, 2), "utf8");
}

function getConfiguredFolderId() {
  const cfg = readJson(CONFIG_FILE, {});
  return cfg.powerbaticsVideosFolderId || DEFAULT_FOLDER_ID;
}

async function getDriveAccessToken() {
  const r = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      client_id: process.env.GOOGLE_CLIENT_ID,
      client_secret: process.env.GOOGLE_CLIENT_SECRET,
      refresh_token: process.env.GOOGLE_REFRESH_TOKEN_PRA,
      grant_type: "refresh_token",
    }),
  });
  const d = await r.json();
  if (!d.access_token) throw new Error("Google token refresh failed: " + JSON.stringify(d));
  return d.access_token;
}

// Mirrors chat_backend.js's getAllDescendantFolderIds — kept as its own
// small copy rather than a cross-module import, since this module already
// reads chat_backend.js's config file directly the same lightweight way.
async function getAllDescendantFolderIds(rootId, accessToken) {
  const all = [rootId];
  let frontier = [rootId];
  let depth = 0;
  while (frontier.length && depth < 8) {
    const orClauses = frontier.map(id => `'${id}' in parents`).join(" or ");
    const q = `(${orClauses}) and mimeType = 'application/vnd.google-apps.folder' and trashed = false`;
    const r = await fetch(
      `https://www.googleapis.com/drive/v3/files?q=${encodeURIComponent(q)}&fields=files(id)&pageSize=1000`,
      { headers: { Authorization: `Bearer ${accessToken}` } }
    );
    const d = await r.json();
    const ids = (d.files || []).map(f => f.id);
    if (!ids.length) break;
    all.push(...ids);
    frontier = ids;
    depth++;
  }
  return all;
}

// "cat_hang-dynacombo Freerun.mp4" -> "Cat Hang Dynacombo Freerun"
function nameFromFilename(filename) {
  const base = filename.replace(/\.[^.]+$/, "");
  return base
    .replace(/[_-]+/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .split(" ")
    .map(w => w ? w[0].toUpperCase() + w.slice(1).toLowerCase() : w)
    .join(" ") || filename;
}

let liveListCache = { key: null, moves: null, expiresAt: 0 };

async function fetchLiveMoves() {
  const folderId = getConfiguredFolderId();
  if (liveListCache.key === folderId && liveListCache.expiresAt > Date.now()) return liveListCache.moves;

  const curated = readJson(DICT_FILE, []);
  const curatedByFileId = new Map(curated.map(m => [m.driveFileId, m]));

  const accessToken = await getDriveAccessToken();
  const folderIds = await getAllDescendantFolderIds(folderId, accessToken);
  const parentsClause = folderIds.map(id => `'${id}' in parents`).join(" or ");
  const q = `(${parentsClause}) and mimeType contains 'video/' and trashed = false`;
  const r = await fetch(
    `https://www.googleapis.com/drive/v3/files?q=${encodeURIComponent(q)}&fields=files(id,name)&pageSize=1000`,
    { headers: { Authorization: `Bearer ${accessToken}` } }
  );
  const d = await r.json();
  const files = d.files || [];

  const moves = files.map((f, i) => {
    const curatedEntry = curatedByFileId.get(f.id);
    if (curatedEntry) return curatedEntry;
    return {
      id: "pb-live-" + f.id,
      name: nameFromFilename(f.name),
      category: "General",
      driveFileId: f.id,
      description: "",
      tags: [],
    };
  });

  liveListCache = { key: folderId, moves, expiresAt: Date.now() + 60 * 1000 };
  return moves;
}

function sendJson(res, status, obj) {
  res.writeHead(status, { "Content-Type": "application/json", "Access-Control-Allow-Origin": "*" });
  res.end(JSON.stringify(obj));
  return true;
}

// ── Training Videos page: all 3 channels, long-forms AND Shorts ─────────
// (Lee, 2026-12-01; was Lee Weiland long-forms only). The list comes from
// content_library.js (same 3-hour cache the chat composer uses), plus view
// counts for "Most popular" (videos.list statistics, 1 quota unit per 50
// videos, cached with the list). Never polled in the background.
const YT_FEED_TTL = 3 * 60 * 60 * 1000;
let ytFeedCache = null, ytFeedAt = 0, ytFeedLoading = null;
// Kept on the volume too, so a restart (deploy) serves the list instantly
// instead of making the first person wait for ~40 YouTube API calls.
const YT_FEED_FILE = join(DATA_DIR, "yt_feed_cache.json");
try { if (existsSync(YT_FEED_FILE)) { const d = JSON.parse(readFileSync(YT_FEED_FILE, "utf8")); if (Array.isArray(d.videos) && d.videos.length) { ytFeedCache = d.videos; ytFeedAt = d.at || 0; } } } catch (e) { console.error("[youtube feed cache]", e.message); }
function saveYtFeed() { try { writeFileSync(YT_FEED_FILE, JSON.stringify({ at: ytFeedAt, videos: ytFeedCache })); } catch {} }
// Anything published on our channels shows in the feed right away (Lee,
// 2026-12-18: Mike's PRA video was live on YouTube but the feed's 3-hour copy
// didn't have it). When someone opens the feed, look at each channel's newest
// uploads (3 quota units, at most once every 3 minutes) and add what's missing.
const NEWEST_TTL = 3 * 60 * 1000;
let newestAt = 0, newestLoading = null;
async function ytPage(playlistId, max) {
  const r = await fetch(`https://www.googleapis.com/youtube/v3/playlistItems?part=snippet,status&maxResults=${max}&playlistId=${playlistId}&key=${process.env.YOUTUBE_API_KEY}`, { signal: AbortSignal.timeout(8000) });
  if (r.status === 404) return []; // a channel with no Shorts has no UUSH list
  const j = await r.json();
  if (!r.ok) throw new Error(j.error?.message || `YouTube ${r.status}`);
  return (j.items || []).filter(i => i.snippet?.resourceId?.videoId && (i.status?.privacyStatus || "public") === "public");
}
async function addNewUploads() {
  const have = new Set(ytFeedCache.map(v => v.id)), added = [];
  await Promise.all(YT_BRANDS.map(async b => {
    try {
      const latest = await ytPage("UU" + b.channel, 15);
      if (latest.every(i => have.has(i.snippet.resourceId.videoId))) return;
      const [longs, shorts] = await Promise.all([ytPage("UULF" + b.channel, 15), ytPage("UUSH" + b.channel, 15)]);
      for (const [kind, items] of [["long", longs], ["short", shorts]]) for (const i of items) {
        const id = i.snippet.resourceId.videoId, th = i.snippet.thumbnails || {};
        if (have.has(id)) continue;
        have.add(id);
        added.push({ id, brand: b.key, brandName: b.name, kind, title: i.snippet.title || "", publishedAt: i.snippet.publishedAt || "", thumb: (th.medium || th.high || th.default || {}).url || `https://i.ytimg.com/vi/${id}/mqdefault.jpg` });
      }
    } catch (e) { console.error("[youtube newest]", b.key, e.message); }
  }));
  if (!added.length) return;
  const views = await fetchViews(added.map(v => v.id));
  const now = new Set(ytFeedCache.map(v => v.id)); // a full refresh may have landed meanwhile
  ytFeedCache = [...added.filter(v => !now.has(v.id)).map(v => ({ ...v, views: views.get(v.id) ?? null, ar: views.ar.get(v.id) || null })), ...ytFeedCache]
    .sort((a, b) => (b.publishedAt || "").localeCompare(a.publishedAt || ""));
  saveYtFeed();
  console.log("[youtube newest] added", added.map(v => v.id).join(" "));
}
// What both list routes wait for: a list to show, with the newest uploads in
// it. Never holds the feed up more than 2.5 seconds.
async function readyYtFeed() {
  if (!ytFeedCache || Date.now() - ytFeedAt > YT_FEED_TTL) { const w = refreshYtFeed(); if (!ytFeedCache) await w; }
  if (!ytFeedCache) return;
  if (!newestLoading && Date.now() - newestAt > NEWEST_TTL) {
    newestAt = Date.now();
    newestLoading = addNewUploads().catch(e => console.error("[youtube newest]", e.message)).finally(() => { newestLoading = null; });
  }
  if (newestLoading) await Promise.race([newestLoading, new Promise(r => setTimeout(r, 2500))]);
}
function refreshYtFeed() {
  ytFeedLoading = ytFeedLoading || fetchChannelFeed()
    .then(v => { ytFeedCache = v; ytFeedAt = Date.now(); newestAt = 0; saveYtFeed(); }) // (its source list can itself be hours old: look for new uploads again)
    .catch(e => { console.error("[youtube feed]", e.message); })
    .finally(() => { ytFeedLoading = null; });
  return ytFeedLoading;
}
function sendGzJson(req, res, body) {
  if (/gzip/.test(String(req.headers["accept-encoding"] || ""))) {
    res.writeHead(200, { "Content-Type": "application/json", "Content-Encoding": "gzip", "Vary": "Accept-Encoding", "Cache-Control": "no-store" });
    res.end(gzipSync(body));
  } else {
    res.writeHead(200, { "Content-Type": "application/json", "Cache-Control": "no-store" });
    res.end(body);
  }
  return true;
}
async function fetchViews(ids) {
  const key = process.env.YOUTUBE_API_KEY;
  const views = new Map();
  views.ar = new Map(); // id -> width/height (the feed shows vertical uploads in a vertical frame)
  for (let i = 0; i < ids.length; i += 50) {
    try {
      const r = await fetch(`https://www.googleapis.com/youtube/v3/videos?part=statistics,player&maxWidth=1000&id=${ids.slice(i, i + 50).join(",")}&key=${key}`, { signal: AbortSignal.timeout(15000) });
      const j = await r.json();
      for (const it of j.items || []) {
        views.set(it.id, Number(it.statistics?.viewCount || 0));
        const w = Number(it.player?.embedWidth), h = Number(it.player?.embedHeight);
        if (w && h) views.ar.set(it.id, Math.round(w / h * 1000) / 1000);
      }
    } catch (e) { console.error("[youtube views]", e.message); }
  }
  return views;
}
async function fetchChannelFeed() {
  const all = await getAllYouTube();
  if (!all.length) throw new Error("no videos from YouTube"); // never cache an empty list
  const views = await fetchViews(all.map(v => v.id));
  return all.map(v => ({ id: v.id, brand: v.brand, brandName: v.brandName, kind: v.kind, title: v.title, publishedAt: v.publishedAt, thumb: v.thumb, views: views.get(v.id) ?? null, ar: views.ar.get(v.id) || null }));
}

// ── Transcripts (searchable) ────────────────────────────────────────────
// { videoId: "plain transcript text" }, gzipped on the volume. Filled by
// tools/sync_yt_transcripts.mjs on Lee's PC (yt-dlp auto-captions, free),
// which posts them here with the CRM bridge key.
const TRANSCRIPTS_FILE = join(DATA_DIR, "yt_transcripts.json.gz");
let transcripts = null; // Map id -> { text, lower }
function loadTranscripts() {
  if (transcripts) return transcripts;
  transcripts = new Map();
  try {
    if (existsSync(TRANSCRIPTS_FILE)) {
      const obj = JSON.parse(gunzipSync(readFileSync(TRANSCRIPTS_FILE)).toString("utf8"));
      for (const [id, text] of Object.entries(obj)) transcripts.set(id, { text, lower: text.toLowerCase() });
    }
  } catch (e) { console.error("[transcripts load]", e.message); }
  return transcripts;
}
function saveTranscripts() {
  const obj = {};
  for (const [id, t] of transcripts) obj[id] = t.text;
  writeFileSync(TRANSCRIPTS_FILE, gzipSync(JSON.stringify(obj)));
}
const bridgeKeyOk = (req) => {
  const k = process.env.PRA_APP_BRIDGE_KEY, got = String(req.headers["x-pra-app-key"] || "");
  return !!k && got.length === k.length && timingSafeEqual(Buffer.from(got), Buffer.from(k));
};
async function readBody(req, max = 30 * 1024 * 1024) {
  const parts = []; let n = 0;
  for await (const c of req) { n += c.length; if (n > max) throw new Error("too large"); parts.push(c); }
  return Buffer.concat(parts);
}
// Every word must appear in the transcript; the snippet is around the first
// place the whole phrase (or else the first word) shows up.
function transcriptMatches(q) {
  const words = q.toLowerCase().split(/\s+/).filter(Boolean);
  if (!words.length) return [];
  const phrase = words.join(" ");
  const out = [];
  for (const [id, t] of loadTranscripts()) {
    if (!words.every(w => t.lower.includes(w))) continue;
    let at = t.lower.indexOf(phrase), len = phrase.length;
    if (at < 0) { at = t.lower.indexOf(words[0]); len = words[0].length; }
    const from = Math.max(0, at - 70), to = Math.min(t.text.length, at + len + 90);
    out.push({ id, snippet: (from > 0 ? "…" : "") + t.text.slice(from, to).trim() + (to < t.text.length ? "…" : "") });
  }
  return out;
}

export async function handleMovesDictionaryRequest(req, res, url) {
  const p = url.pathname;

  // The Videos feed's list (feed.js), trimmed to what it shows:
  // [id, "s"|"l", title, brandName, width/height, publishedAt]. ~1/3 the size.
  if (req.method === "GET" && p === "/api/moves-dictionary/feed-list") {
    await readyYtFeed();
    if (!ytFeedCache) return sendJson(res, 502, { error: "Couldn't load the videos right now." });
    return sendGzJson(req, res, JSON.stringify({ v: ytFeedCache.map(v => [v.id, v.kind === "short" ? "s" : "l", v.title, v.brandName || "", v.ar || 0, (v.publishedAt || "").slice(0, 19)]) }));
  }

  if (req.method === "GET" && p === "/api/moves-dictionary/youtube") {
    await readyYtFeed();
    if (!ytFeedCache) return sendJson(res, 502, { error: "Couldn't load the videos right now." });
    const have = loadTranscripts();
    const body = JSON.stringify({ videos: ytFeedCache.map(v => ({ ...v, hasTranscript: have.has(v.id) })) });
    // ~450 KB for 1,500+ videos: gzip it (about 1/6 the size) for phones.
    if (/gzip/.test(String(req.headers["accept-encoding"] || ""))) {
      res.writeHead(200, { "Content-Type": "application/json", "Content-Encoding": "gzip", "Vary": "Accept-Encoding", "Cache-Control": "no-store" });
      res.end(gzipSync(body));
    } else {
      res.writeHead(200, { "Content-Type": "application/json", "Cache-Control": "no-store" });
      res.end(body);
    }
    return true;
  }

  // Transcript search: [{ id, snippet }] for every video whose transcript has all the words.
  if (req.method === "GET" && p === "/api/moves-dictionary/search") {
    const q = (url.searchParams.get("q") || "").trim().slice(0, 100);
    return sendJson(res, 200, { matches: q.length >= 2 ? transcriptMatches(q) : [] });
  }
  // Transcript sync (tools/sync_yt_transcripts.mjs, bridge key): GET = ids we have; POST { transcripts: { id: text } } merges.
  if (p === "/api/moves-dictionary/transcripts") {
    if (!bridgeKeyOk(req)) { req.resume(); return sendJson(res, 401, { error: "bad key" }); }
    if (req.method === "GET") return sendJson(res, 200, { ids: [...loadTranscripts().keys()] });
    if (req.method === "POST") {
      try {
        const body = JSON.parse((await readBody(req)).toString("utf8"));
        let added = 0;
        for (const [id, text] of Object.entries(body.transcripts || {})) {
          if (!/^[A-Za-z0-9_-]{11}$/.test(id) || typeof text !== "string" || !text.trim()) continue;
          loadTranscripts().set(id, { text: text.trim(), lower: text.trim().toLowerCase() }); added++;
        }
        if (added) saveTranscripts();
        return sendJson(res, 200, { added, total: transcripts.size });
      } catch (e) { return sendJson(res, 400, { error: e.message }); }
    }
  }

  if (req.method === "GET" && p === "/api/moves-dictionary/moves") {
    let moves;
    try {
      moves = await fetchLiveMoves();
    } catch (e) {
      // Drive unreachable/misconfigured folder — fall back to whatever was
      // last hand-curated rather than showing nothing at all.
      moves = readJson(DICT_FILE, []);
    }
    const q = (url.searchParams.get("q") || "").toLowerCase().trim();
    const category = url.searchParams.get("category");
    let results = moves;
    if (category) results = results.filter(m => m.category === category);
    if (q) {
      results = results.filter(m =>
        m.name.toLowerCase().includes(q) ||
        m.description.toLowerCase().includes(q) ||
        m.tags.some(t => t.toLowerCase().includes(q))
      );
    }
    const categories = Array.from(new Set(moves.map(m => m.category))).sort();
    return sendJson(res, 200, { moves: results, categories });
  }

  const mediaMatch = p.match(/^\/api\/moves-dictionary\/media\/([^/]+)$/);
  if (mediaMatch && req.method === "GET") {
    const fileId = mediaMatch[1];
    try {
      const accessToken = await getDriveAccessToken();
      await new Promise((resolve, reject) => {
        const headers = { Authorization: `Bearer ${accessToken}` };
        if (req.headers.range) headers.Range = req.headers.range;
        const driveReq = httpsRequest({
          hostname: "www.googleapis.com",
          path: `/drive/v3/files/${fileId}?alt=media`,
          method: "GET",
          headers,
        }, driveRes => {
          const passHeaders = {};
          ["content-type", "content-length", "content-range", "accept-ranges"].forEach(h => {
            if (driveRes.headers[h]) passHeaders[h.replace(/(^|-)([a-z])/g, (_, p1, p2) => p1 + p2.toUpperCase())] = driveRes.headers[h];
          });
          res.writeHead(driveRes.statusCode, passHeaders);
          driveRes.pipe(res);
          driveRes.on("end", resolve);
        });
        driveReq.on("error", reject);
        driveReq.end();
      });
    } catch (e) {
      res.writeHead(500); res.end("Media fetch failed: " + e.message);
    }
    return true;
  }

  return false;
}
