// Fills the Training Videos page's transcript search (moves_dictionary_backend.js).
// Run on Lee's PC from the chat-app folder:  node tools/sync_yt_transcripts.mjs
// - lists every video on the page (all 3 channels, long-forms + Shorts),
// - asks the app which ones already have a transcript,
// - takes the rest from Idea Lab's transcript DB, else yt-dlp auto-captions
//   (free, same as Idea Lab), and posts them to the app in batches.
// Videos with no English captions are remembered in tools/.yt_no_captions.json
// and skipped next time. The bridge key is read from Railway, never stored.
import { execFileSync, execFile } from "child_process";
import { existsSync, readFileSync, writeFileSync, mkdirSync, readdirSync, rmSync } from "fs";
import { join, dirname } from "path";
import { fileURLToPath } from "url";
import { tmpdir } from "os";
import { DatabaseSync } from "node:sqlite";

const here = dirname(fileURLToPath(import.meta.url));
const APP = process.argv[2] || "https://app-production-3c6a1.up.railway.app";
const YTDLP = join(here, "..", "..", "yt-dlp.exe");
const IDEA_DB = join(here, "..", "..", "idea-lab", "data", "idealab.db");
const NONE_FILE = join(here, ".yt_no_captions.json");

const kv = execFileSync("railway", ["variables", "--kv"], { cwd: join(here, ".."), encoding: "utf8", shell: true });
const KEY = (kv.match(/^PRA_APP_BRIDGE_KEY=(.*)$/m) || [])[1]?.trim();
if (!KEY) throw new Error("PRA_APP_BRIDGE_KEY not found in railway variables");

function vttToText(vtt) {
  const lines = [];
  for (const block of vtt.split(/\r?\n\r?\n/)) {
    if (!/-->/.test(block)) continue;
    for (const l of block.split(/\r?\n/)) {
      if (!l || /-->/.test(l) || /^(WEBVTT|Kind:|Language:|NOTE)/.test(l)) continue;
      const clean = l.replace(/<[^>]+>/g, "").replace(/&amp;/g, "&").replace(/&gt;/g, ">").replace(/&lt;/g, "<")
        .replace(/\[(music|applause|laughter)\]/gi, "").trim();
      if (clean && clean !== lines[lines.length - 1]) lines.push(clean);
    }
  }
  const merged = [];
  for (const l of lines) {
    const prev = merged[merged.length - 1];
    if (prev && l.startsWith(prev)) merged[merged.length - 1] = l;
    else if (prev && prev.endsWith(l)) continue;
    else merged.push(l);
  }
  return merged.join(" ").replace(/\s+/g, " ").trim();
}

function ytdlp(id) {
  return new Promise((resolve) => {
    const dir = join(tmpdir(), "pra-subs", id);
    mkdirSync(dir, { recursive: true });
    execFile(YTDLP, ["--skip-download", "--write-auto-subs", "--write-subs", "--sub-langs", "en.*,en", "--sub-format", "vtt",
      "--no-warnings", "-o", join(dir, "%(id)s"), `https://www.youtube.com/watch?v=${id}`],
      { timeout: 90000, windowsHide: true }, (err) => {
        try {
          const files = existsSync(dir) ? readdirSync(dir).filter(f => f.endsWith(".vtt")) : [];
          const f = files.find(x => /\.en\.vtt$/.test(x)) || files.find(x => /\.en-[A-Za-z]+\.vtt$/.test(x) && !/orig/.test(x)) || files[0];
          const text = f ? vttToText(readFileSync(join(dir, f), "utf8")) : "";
          resolve({ text, rateLimited: !f && err && /429|Too Many Requests/i.test(String(err.message)) });
        } catch { resolve({ text: "" }); }
        finally { rmSync(dir, { recursive: true, force: true }); }
      });
  });
}

const api = async (path, opts = {}) => {
  const r = await fetch(APP + path, { ...opts, headers: { "x-pra-app-key": KEY, "content-type": "application/json", ...(opts.headers || {}) } });
  const j = await r.json();
  if (!r.ok) throw new Error(path + ": " + (j.error || r.status));
  return j;
};

const videos = (await api("/api/moves-dictionary/youtube")).videos;
const have = new Set((await api("/api/moves-dictionary/transcripts")).ids);
const none = new Set(existsSync(NONE_FILE) ? JSON.parse(readFileSync(NONE_FILE, "utf8")) : []);
const missing = videos.filter(v => !have.has(v.id) && !none.has(v.id));
console.log(`${videos.length} videos, ${have.size} have transcripts, ${missing.length} to fetch`);

let batch = {};
async function flush() {
  if (!Object.keys(batch).length) return;
  const send = batch; batch = {};
  const r = await api("/api/moves-dictionary/transcripts", { method: "POST", body: JSON.stringify({ transcripts: send }) });
  console.log(`  saved ${r.added} (app now has ${r.total})`);
}

const idea = existsSync(IDEA_DB) ? new DatabaseSync(IDEA_DB, { readOnly: true }) : null;
let n = 0, pausedUntil = 0;
async function one(v) {
  const row = idea?.prepare("SELECT text FROM transcripts WHERE video_id=? AND text IS NOT NULL AND text<>''").get(v.id);
  let text = row?.text || "";
  if (!text) {
    while (Date.now() < pausedUntil) await new Promise(r => setTimeout(r, 2000));
    let res = await ytdlp(v.id);
    if (res.rateLimited) { console.log("  rate limited, pausing 60s"); pausedUntil = Date.now() + 60000; await new Promise(r => setTimeout(r, 60000)); res = await ytdlp(v.id); }
    text = res.text;
    if (!text && !res.rateLimited) { none.add(v.id); writeFileSync(NONE_FILE, JSON.stringify([...none])); }
  }
  if (text) batch[v.id] = text;
  if (++n % 20 === 0) console.log(`${n}/${missing.length}`);
  if (Object.keys(batch).length >= 25) await flush();
}
// One at a time with a short gap: 4 at once got YouTube rate limits (429).
const queue = missing.slice();
await Promise.all(Array.from({ length: 1 }, async () => { while (queue.length) { await one(queue.shift()); await new Promise(r => setTimeout(r, 1500)); } }));
await flush();
console.log("done");
