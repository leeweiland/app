// Re-saves old call recordings as fast-start MP4s with a poster frame, in a
// child process of its own (the busy main server downloaded at ~0.6 MB/s;
// a separate process gets ~90 MB/s). Started by chat_backend.js at boot.
// argv: <dataDir> <ffmpegPath> <recordingsFolderId> <imagesFolderId>
// Progress in <dataDir>/chat_recording_fix.json, so a restart resumes.
const fs = require("fs");
const path = require("path");
const os = require("os");
const https = require("https");
const { execFile } = require("child_process");
const { DatabaseSync } = require("node:sqlite");

const [DATA_DIR, FFMPEG, REC_FOLDER, IMG_FOLDER] = process.argv.slice(2);
const STATE_FILE = path.join(DATA_DIR, "chat_recording_fix.json");
const CACHE_DIR = path.join(os.tmpdir(), "pra-media-cache");
const PARALLEL = 3;

let tok = null, tokAt = 0;
async function token() {
  if (tok && Date.now() - tokAt < 40 * 60 * 1000) return tok;
  const r = await fetch("https://oauth2.googleapis.com/token", { method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ client_id: process.env.GOOGLE_CLIENT_ID, client_secret: process.env.GOOGLE_CLIENT_SECRET, refresh_token: process.env.GOOGLE_REFRESH_TOKEN_PRA, grant_type: "refresh_token" }) });
  const d = await r.json();
  if (!d.access_token) throw new Error("token refresh failed");
  tok = d.access_token; tokAt = Date.now();
  return tok;
}
function readState() { try { return JSON.parse(fs.readFileSync(STATE_FILE, "utf8")); } catch { return { done: {}, failed: {} }; } }
function saveMark(fileId, ok) {
  const s = readState();
  if (ok) s.done[fileId] = ok; else s.failed[fileId] = (s.failed[fileId] || 0) + 1;
  const tmp = STATE_FILE + ".tmp" + process.pid;
  fs.writeFileSync(tmp, JSON.stringify(s, null, 2)); fs.renameSync(tmp, STATE_FILE);
}
function download(fileId, dest, accessToken) {
  return new Promise((resolve, reject) => {
    const req = https.request({ hostname: "www.googleapis.com", path: `/drive/v3/files/${fileId}?alt=media&supportsAllDrives=true`, headers: { Authorization: `Bearer ${accessToken}` } }, (res) => {
      if (res.statusCode !== 200) { res.resume(); return reject(new Error("download " + res.statusCode)); }
      const out = fs.createWriteStream(dest);
      res.pipe(out);
      out.on("finish", resolve); out.on("error", reject); res.on("error", reject);
    });
    req.on("error", reject);
    req.setTimeout(30 * 60 * 1000, () => req.destroy(new Error("download timeout")));
    req.end();
  });
}
function upload(urlPath, method, file, mime, accessToken, extraHeaders = {}) {
  return new Promise((resolve, reject) => {
    const size = fs.statSync(file).size;
    const req = https.request({ hostname: "www.googleapis.com", path: urlPath, method, headers: { Authorization: `Bearer ${accessToken}`, "Content-Type": mime, "Content-Length": size, ...extraHeaders } }, (res) => {
      let body = ""; res.on("data", c => body += c);
      res.on("end", () => res.statusCode < 300 ? resolve(JSON.parse(body || "{}")) : reject(new Error(`upload ${res.statusCode} ${body.slice(0, 200)}`)));
    });
    req.on("error", reject);
    req.setTimeout(60 * 60 * 1000, () => req.destroy(new Error("upload timeout")));
    fs.createReadStream(file).pipe(req);
  });
}
function ffmpeg(args, ms) { return new Promise((res, rej) => execFile(FFMPEG, args, { timeout: ms, maxBuffer: 32 * 1024 * 1024 }, e => e ? rej(e) : res())); }

async function uploadPoster(jpg, label, accessToken) {
  // multipart: metadata + jpeg
  const boundary = "b" + Date.now();
  const meta = JSON.stringify({ name: `${label} VIDEO THUMBNAIL.jpg`.toUpperCase(), parents: [IMG_FOLDER], mimeType: "image/jpeg" });
  const body = Buffer.concat([
    Buffer.from(`--${boundary}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${meta}\r\n--${boundary}\r\nContent-Type: image/jpeg\r\n\r\n`),
    fs.readFileSync(jpg), Buffer.from(`\r\n--${boundary}--`),
  ]);
  const tmp = jpg + ".mp"; fs.writeFileSync(tmp, body);
  try { return (await upload("/upload/drive/v3/files?uploadType=multipart&supportsAllDrives=true&fields=id", "POST", tmp, `multipart/related; boundary=${boundary}`, accessToken)).id; }
  finally { try { fs.unlinkSync(tmp); } catch {} }
}

async function fixOne(db, fileId) {
  const base = path.join(os.tmpdir(), `recfix-${fileId}`);
  const src = base + ".mp4", out = base + "-fs.mp4", jpg = base + ".jpg";
  try {
    let t = await token();
    const meta = await (await fetch(`https://www.googleapis.com/drive/v3/files/${fileId}?supportsAllDrives=true&fields=name,parents,trashed`, { headers: { Authorization: `Bearer ${t}` } })).json();
    if (meta.trashed || !(meta.parents || []).includes(REC_FOLDER)) { saveMark(fileId, "skip"); return; }
    await download(fileId, src, t);
    await ffmpeg(["-y", "-hide_banner", "-loglevel", "error", "-i", src, "-map", "0", "-c", "copy", "-movflags", "+faststart", out], 30 * 60 * 1000);
    let poster = null;
    try { await ffmpeg(["-y", "-loglevel", "error", "-ss", "3", "-i", out, "-frames:v", "1", "-vf", "scale=640:-2", "-q:v", "4", jpg], 60000); } catch {}
    t = await token();
    if (fs.existsSync(jpg)) { try { poster = await uploadPoster(jpg, String(meta.name || "CALL").replace(/\.mp4$/i, ""), t); } catch (e) { console.error("[recording fix] poster", fileId, e.message); } }
    await upload(`/upload/drive/v3/files/${fileId}?uploadType=media&supportsAllDrives=true`, "PATCH", out, "video/mp4", t);
    for (const f of [path.join(CACHE_DIR, fileId), path.join(CACHE_DIR, fileId + ".json")]) { try { fs.unlinkSync(f); } catch {} }
    if (poster) db.prepare("UPDATE messages SET posterFileId = ? WHERE driveFileId = ?").run(poster, fileId);
    saveMark(fileId, new Date().toISOString());
    console.log("[recording fix] done", fileId, meta.name);
  } catch (e) {
    saveMark(fileId, null);
    console.error("[recording fix] failed", fileId, e.message);
  } finally {
    for (const f of [src, out, jpg]) { try { fs.unlinkSync(f); } catch {} }
  }
}

// Lazy (Lee 2026-12-07): only recordings someone actually scrolls to. The
// server drops their file ids in chat_recording_fix_queue.json when the
// video is first requested; this worker stays up and works that queue.
const QUEUE_FILE = path.join(DATA_DIR, "chat_recording_fix_queue.json");
function readQueue() { try { const q = JSON.parse(fs.readFileSync(QUEUE_FILE, "utf8")); return Array.isArray(q) ? q : []; } catch { return []; } }
(async () => {
  const db = new DatabaseSync(path.join(DATA_DIR, "chat_messages.db"));
  try { db.exec("PRAGMA busy_timeout = 10000"); } catch {}
  for (const f of fs.readdirSync(os.tmpdir())) if (f.startsWith("recfix-")) { try { fs.unlinkSync(path.join(os.tmpdir(), f)); } catch {} }
  const running = new Set();
  const backlog = () => db.prepare("SELECT driveFileId, name FROM messages WHERE type = 'video' AND posterFileId IS NULL AND driveFileId IS NOT NULL AND driveFileName IS NOT NULL ORDER BY createdAt DESC").all()
    .filter(r => / \d{4}-\d{2}-\d{2}\.mp4$/.test(r.name || "")).map(r => r.driveFileId);
  console.log("[recording fix] worker up (scrolled-to first, then backlog)");
  for (;;) {
    const st = readState();
    const ok = id => !running.has(id) && !st.done[id] && (st.failed[id] || 0) < 3;
    for (const id of readQueue()) {
      if (running.size >= PARALLEL) break;
      if (!ok(id)) continue;
      running.add(id);
      fixOne(db, id).finally(() => running.delete(id));
    }
    // Background backlog (Lee 2026-12-07 "keep the background working"):
    // when nothing scrolled-to is waiting, fix the rest one at a time,
    // newest first. Scrolled-to recordings still jump ahead.
    if (running.size === 0) {
      const next = backlog().find(ok);
      if (next) { running.add(next); fixOne(db, next).finally(() => running.delete(next)); }
    }
    await new Promise(r => setTimeout(r, 3000));
  }
})().catch(e => { console.error("[recording fix] worker", e.message); process.exit(1); });
