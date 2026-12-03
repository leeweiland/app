// favorites_montage_backend.js — the highlight reel at the top of a
// student's Physique Builder Reports tab.
//
// Built from the student's OWN training videos (every video they've sent in
// any chat), cut to one of Lee's ElevenLabs songs (assets/reel_music,
// 125 BPM, trimmed so 0s is a downbeat 4 bars before the drop):
//  - each video is scanned for motion (tiny grayscale frames at 6fps) and its
//    highest-motion windows are kept, so the reel shows the move, not the
//    walk-up to the camera;
//  - every cut lands on a bar (4 beats = 1.92s), with a short white flash;
//  - clips run oldest -> newest, so the reel reads as progress;
//  - vertical phone clips sit on a blurred fill of themselves, no black bars.
//
// Builds run in the background, one at a time (ffmpeg is async so the chat
// server never blocks). GET /api/body-reports/montage returns the cached reel
// and, when the student has sent new videos since it was built, rebuilds it
// in the background; the page polls while `building` is true.
// (File/route names still say "montage"/"favorites" from the first version,
// which used coach-favorited media.)

import { writeFileSync, unlinkSync, createReadStream, createWriteStream, existsSync } from "fs";
import { join, dirname } from "path";
import { tmpdir } from "os";
import { randomUUID } from "crypto";
import { execFile } from "child_process";
import { promisify } from "util";
import { Readable } from "stream";
import { pipeline } from "stream/promises";
import { fileURLToPath } from "url";
import ffmpegPath from "ffmpeg-static";
import {
  readJson, writeJson, getSessionUser, resolveTargetUser, getDriveAccessToken, uploadStreamToDrive, sendJson, streamDriveMedia,
} from "./chat_backend.js";
import { getVideosBySender } from "./chat_messages_sqlite.js";

const run = promisify(execFile);
const __dirname = dirname(fileURLToPath(import.meta.url));

const MONTAGES_FILE = "chat_body_montages.json"; // { [userId]: { driveFileId, createdAt, clipCount, sourceKey, v } }
const REEL_VERSION = 2; // bump to rebuild every cached reel on next view
const SONG_PATH = join(__dirname, "assets", "reel_music", "pra_reel_125bpm.mp3");
const BEAT = 60 / 125;
const SEG = BEAT * 4;            // one bar per clip
const OUT_W = 1280, OUT_H = 720;
const MAX_VIDEOS = 16;           // most recent videos scanned
const MAX_SEGMENTS = 16;         // ~31s of music
const MIN_SEGMENTS = 12;         // few videos -> more moments from each
const MOTION_FPS = 6;
const MW = 48, MH = 27;          // motion-analysis frame size

function ownVideos(user) {
  return getVideosBySender(user.id).filter(m => m.driveFileId).slice(0, MAX_VIDEOS);
}
function sourceKeyFor(videos) {
  return `${REEL_VERSION}:` + videos.map(v => v.id).sort().join(",");
}

async function downloadDriveFile(fileId, accessToken, destPath) {
  const r = await fetch(`https://www.googleapis.com/drive/v3/files/${fileId}?alt=media`, {
    headers: { Authorization: `Bearer ${accessToken}` },
  });
  if (!r.ok) throw new Error(`Drive download failed for ${fileId}: ${r.status}`);
  await pipeline(Readable.fromWeb(r.body), createWriteStream(destPath));
}

// Per-frame motion (mean abs difference vs the previous frame), at MOTION_FPS.
async function motionSeries(path) {
  const { stdout } = await run(ffmpegPath, [
    "-v", "error", "-threads", "2", "-i", path,
    "-vf", `fps=${MOTION_FPS},scale=${MW}:${MH},format=gray`, "-f", "rawvideo", "-",
  ], { encoding: "buffer", maxBuffer: 64 * 1024 * 1024, timeout: 180000 });
  const fs = MW * MH, n = Math.floor(stdout.length / fs);
  const out = new Float64Array(n);
  for (let i = 1; i < n; i++) {
    let s = 0;
    const a = (i - 1) * fs, b = i * fs;
    for (let k = 0; k < fs; k++) s += Math.abs(stdout[b + k] - stdout[a + k]);
    out[i] = s / fs;
  }
  return out;
}

// Non-overlapping windows of `len` seconds, best motion first.
function bestWindows(series, len) {
  const dur = series.length / MOTION_FPS;
  if (dur < len + 0.2) return dur >= 1 ? [{ start: 0, score: 0, len: Math.min(len, dur) }] : [];
  const w = Math.round(len * MOTION_FPS);
  const cands = [];
  for (let s = Math.round(0.3 * MOTION_FPS); s + w <= series.length; s += Math.round(MOTION_FPS / 2)) {
    let sum = 0;
    for (let k = s; k < s + w; k++) sum += series[k];
    cands.push({ start: s / MOTION_FPS, score: sum / w, len });
  }
  cands.sort((a, b) => b.score - a.score);
  const picked = [];
  for (const c of cands) {
    if (picked.every(p => c.start + len <= p.start - 0.25 || c.start >= p.start + len + 0.25)) picked.push(c);
  }
  // Drop near-static windows (phone propped up, nothing happening) once a
  // video has at least one good one.
  const top = picked[0]?.score || 0;
  return picked.filter((p, i) => i === 0 || p.score >= top * 0.35);
}

async function renderSegment(src, start, len, outPath, { first, last }) {
  const fades = [];
  fades.push(first ? `fade=t=in:st=0:d=0.4` : `fade=t=in:st=0:d=0.12:color=white`);
  if (last) fades.push(`fade=t=out:st=${(len - 1).toFixed(2)}:d=1`);
  const fc =
    `[0:v]split=2[a][b];` +
    `[a]scale=320:180:force_original_aspect_ratio=increase,crop=320:180,boxblur=10:2,eq=brightness=-0.12:saturation=0.8,scale=${OUT_W}:${OUT_H},setsar=1[bg];` +
    `[b]scale=${OUT_W}:${OUT_H}:force_original_aspect_ratio=decrease,setsar=1[fg];` +
    `[bg][fg]overlay=(W-w)/2:(H-h)/2,fps=30,tpad=stop_mode=clone:stop_duration=${len.toFixed(2)},format=yuv420p,${fades.join(",")}[v]`;
  await run(ffmpegPath, [
    "-y", "-v", "error", "-threads", "2", "-ss", start.toFixed(3), "-t", len.toFixed(3), "-i", src,
    "-filter_complex", fc, "-map", "[v]", "-an", "-t", len.toFixed(3),
    "-c:v", "libx264", "-preset", "veryfast", "-crf", "21", "-r", "30", outPath,
  ], { timeout: 180000 });
}

async function renderAndUploadMontage(user, videos) {
  if (!videos.length) return null;
  const accessToken = await getDriveAccessToken();
  const ts = randomUUID();
  const temp = [];
  const tmp = name => { const p = join(tmpdir(), `reel_${ts}_${name}`); temp.push(p); return p; };
  try {
    // Oldest first: the reel reads as progress.
    const ordered = [...videos].sort((a, b) => new Date(a.createdAt) - new Date(b.createdAt));
    const sources = [];
    for (let i = 0; i < ordered.length; i++) {
      const raw = tmp(`raw_${i}.mp4`);
      try {
        await downloadDriveFile(ordered[i].driveFileId, accessToken, raw);
        const windows = bestWindows(await motionSeries(raw), SEG);
        if (windows.length) sources.push({ idx: i, raw, windows });
      } catch (e) {
        console.error("[reel] skipping video", ordered[i].id, e.message);
      }
    }
    if (!sources.length) return null;

    // Round-robin each video's next-best moment until the reel is full, so
    // a student with 2 long videos still gets a full reel and one with 16
    // gets one moment from each.
    const target = Math.min(MAX_SEGMENTS, Math.max(MIN_SEGMENTS, sources.length));
    const picks = [];
    for (let round = 0; picks.length < target; round++) {
      let added = false;
      for (const s of sources) {
        if (picks.length >= target) break;
        if (s.windows[round]) { picks.push({ src: s, w: s.windows[round] }); added = true; }
      }
      if (!added) break;
    }
    picks.sort((a, b) => a.src.idx - b.src.idx || a.w.start - b.w.start);

    // The last clip holds for two bars and fades out with the song.
    const segs = [];
    for (let i = 0; i < picks.length; i++) {
      const last = i === picks.length - 1;
      const { src, w } = picks[i];
      const len = last ? SEG * 2 : SEG; // short sources are padded (tpad) so every cut stays on the bar
      const out = tmp(`seg_${i}.mp4`);
      await renderSegment(src.raw, w.start, len, out, { first: i === 0, last });
      segs.push({ out, len });
    }

    const list = tmp("list.txt");
    writeFileSync(list, segs.map(s => `file '${s.out.replace(/'/g, "'\\''")}'`).join("\n"), "utf8");
    const silent = tmp("silent.mp4");
    await run(ffmpegPath, ["-y", "-v", "error", "-f", "concat", "-safe", "0", "-i", list, "-c", "copy", silent], { timeout: 120000 });

    const total = segs.reduce((a, s) => a + s.len, 0);
    const out = tmp("out.mp4");
    await run(ffmpegPath, [
      "-y", "-v", "error", "-i", silent, "-i", SONG_PATH,
      "-map", "0:v", "-map", "1:a", "-c:v", "copy",
      "-af", `afade=t=out:st=${Math.max(0, total - 1.5).toFixed(2)}:d=1.5`,
      "-c:a", "aac", "-b:a", "160k", "-t", total.toFixed(3), "-movflags", "+faststart", out,
    ], { timeout: 120000 });

    const cfg = readJson("chat_admin_config.json", {});
    const uploaded = await uploadStreamToDrive(createReadStream(out), {
      name: `${user.first} ${user.last} HIGHLIGHT REEL ${new Date().toISOString().slice(0, 10)}`.toUpperCase() + ".mp4",
      mimeType: "video/mp4",
      folderId: cfg.physiqueMontageFolderId || cfg.favoritesFolderId || cfg.chatVideosFolderId,
      accessToken,
    });
    return { driveFileId: uploaded.id, createdAt: new Date().toISOString(), clipCount: picks.length, videoCount: sources.length };
  } finally {
    temp.forEach(p => { try { if (existsSync(p)) unlinkSync(p); } catch {} });
  }
}

function getCachedMontage(userId) {
  return readJson(MONTAGES_FILE, {})[userId] || null;
}
function setCachedMontage(userId, montage) {
  const all = readJson(MONTAGES_FILE, {});
  all[userId] = montage;
  writeJson(MONTAGES_FILE, all);
}

// One build at a time across the whole server; a user is never queued twice.
const building = new Set();
let queue = Promise.resolve();
function startBuild(user) {
  if (building.has(user.id)) return;
  building.add(user.id);
  queue = queue.then(async () => {
    try {
      const videos = ownVideos(user);
      const montage = await renderAndUploadMontage(user, videos);
      if (montage) setCachedMontage(user.id, { ...montage, sourceKey: sourceKeyFor(videos), v: REEL_VERSION });
    } catch (e) {
      console.error("[reel] build failed for", user.id, e.stack || e);
    } finally {
      building.delete(user.id);
    }
  });
}

function reelState(user) {
  const videos = ownVideos(user);
  const cached = getCachedMontage(user.id);
  const current = cached && cached.v === REEL_VERSION ? cached : null;
  const stale = videos.length && (!current || current.sourceKey !== sourceKeyFor(videos));
  return { videos, current, stale };
}

export async function handleFavoritesMontageRequest(req, res, url) {
  if (url.pathname === "/api/body-reports/montage" && req.method === "GET") {
    const user = resolveTargetUser(req, url);
    if (!user) return sendJson(res, 401, { error: "Not logged in" }), true;
    const { videos, current, stale } = reelState(user);
    if (stale) startBuild(user);
    sendJson(res, 200, { montage: current, building: building.has(user.id), videoCount: videos.length });
    return true;
  }

  if (url.pathname === "/api/body-reports/montage/regenerate" && req.method === "POST") {
    const user = getSessionUser(req);
    if (!user) return sendJson(res, 401, { error: "Not logged in" }), true;
    const { videos, current } = reelState(user);
    if (videos.length) startBuild(user);
    sendJson(res, 200, { montage: current, building: building.has(user.id), videoCount: videos.length });
    return true;
  }

  // Authenticated proxy for playing the reel back -- the file id is opaque
  // and never listed anywhere, so login is enough.
  const mediaMatch = url.pathname.match(/^\/api\/body-reports\/montage\/media\/([^/]+)$/);
  if (mediaMatch && req.method === "GET") {
    const user = getSessionUser(req);
    if (!user) { res.writeHead(401); res.end(); return true; }
    try {
      const accessToken = await getDriveAccessToken();
      await streamDriveMedia(req, res, mediaMatch[1], accessToken);
    } catch (e) {
      res.writeHead(500); res.end("Media fetch failed: " + e.message);
    }
    return true;
  }

  return false;
}
