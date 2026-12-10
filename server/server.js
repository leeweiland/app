// PRA Teleprompter — script sync server.
// One user (Lee). Scripts live in one JSON file on the Railway volume.
// Every request to /api/* needs "Authorization: Bearer <TP_KEY>".
// The web editor (public/index.html) and the iPhone app both use the same API.

const http = require("http");
const fs = require("fs");
const path = require("path");
const crypto = require("crypto");

const PORT = process.env.PORT || 8080;
const KEY = process.env.TP_KEY || "";
const DATA_DIR = process.env.RAILWAY_VOLUME_MOUNT_PATH || path.join(__dirname, "data");
const DATA_FILE = path.join(DATA_DIR, "scripts.json");
const PUBLIC_DIR = path.join(__dirname, "public");

fs.mkdirSync(DATA_DIR, { recursive: true });

let scripts = {};
try { scripts = JSON.parse(fs.readFileSync(DATA_FILE, "utf8")); } catch { scripts = {}; }

const DIAG = [];
let saveTimer = null;
function save() {
  clearTimeout(saveTimer);
  saveTimer = setTimeout(() => {
    const tmp = DATA_FILE + ".tmp";
    fs.writeFileSync(tmp, JSON.stringify(scripts));
    fs.renameSync(tmp, DATA_FILE);
  }, 150);
}

function authed(req) {
  if (!KEY) return false;
  const h = req.headers.authorization || "";
  const got = h.startsWith("Bearer ") ? h.slice(7).trim() : "";
  const a = Buffer.from(got), b = Buffer.from(KEY);
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

function send(res, code, obj) {
  res.writeHead(code, { "Content-Type": "application/json", "Cache-Control": "no-store" });
  res.end(JSON.stringify(obj));
}

function readBody(req) {
  return new Promise((resolve, reject) => {
    let data = "";
    req.on("data", (c) => { data += c; if (data.length > 5e6) req.destroy(); });
    req.on("end", () => { try { resolve(data ? JSON.parse(data) : {}); } catch (e) { reject(e); } });
    req.on("error", reject);
  });
}

function clean(s) {
  return {
    id: s.id,
    title: s.title || "",
    body: s.body || "",
    createdAt: s.createdAt || s.updatedAt || Date.now(),
    updatedAt: s.updatedAt || Date.now(),
    deleted: !!s.deleted,
  };
}

const MIME = { ".html": "text/html; charset=utf-8", ".js": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml", ".png": "image/png", ".ico": "image/x-icon", ".json": "application/json" };

http.createServer(async (req, res) => {
  const url = new URL(req.url, "http://x");
  const p = url.pathname;

  if (p === "/health") return send(res, 200, { ok: true });
  // VoiceGlide diagnostics from the phone (in memory, last 400 lines; read with the key).
  if (p === "/api/diag") {
    if (!authed(req)) return send(res, 401, { error: "unauthorized" });
    if (req.method === "POST") {
      let raw = "";
      req.on("data", (c) => { raw += c; if (raw.length > 200000) req.destroy(); });
      req.on("end", () => {
        try { for (const e of [].concat(JSON.parse(raw))) DIAG.push(e); } catch {}
        while (DIAG.length > 400) DIAG.shift();
        send(res, 200, { ok: true });
      });
      return;
    }
    return send(res, 200, { diag: DIAG });
  }
  // The phone app reloads itself when this changes (new web UI deployed).
  if (p === "/api/version") {
    let v = 0;
    try { v = Math.round(fs.statSync(path.join(PUBLIC_DIR, "app.html")).mtimeMs); } catch {}
    return send(res, 200, { v });
  }

  if (p.startsWith("/api/")) {
    if (!authed(req)) return send(res, 401, { error: "unauthorized" });

    // GET /api/scripts?since=<ms> — every script (tombstones included so devices drop deleted ones)
    if (p === "/api/scripts" && req.method === "GET") {
      const since = Number(url.searchParams.get("since") || 0);
      const list = Object.values(scripts).filter((s) => s.updatedAt > since).map(clean);
      list.sort((a, b) => b.updatedAt - a.updatedAt);
      return send(res, 200, { scripts: list, now: Date.now() });
    }

    const m = p.match(/^\/api\/scripts\/([A-Za-z0-9-]{1,64})$/);
    if (m) {
      const id = m[1];
      if (req.method === "GET") {
        const s = scripts[id];
        return s && !s.deleted ? send(res, 200, clean(s)) : send(res, 404, { error: "not found" });
      }
      // PUT = create or update. Last write wins by updatedAt; an older write gets the newer server copy back.
      if (req.method === "PUT") {
        let b;
        try { b = await readBody(req); } catch { return send(res, 400, { error: "bad json" }); }
        const incoming = clean({ ...b, id, updatedAt: Number(b.updatedAt) || Date.now() });
        const cur = scripts[id];
        if (cur && cur.updatedAt > incoming.updatedAt) return send(res, 200, { script: clean(cur), stale: true });
        if (cur && cur.createdAt) incoming.createdAt = cur.createdAt;
        scripts[id] = incoming;
        save();
        return send(res, 200, { script: incoming });
      }
      if (req.method === "DELETE") {
        const cur = scripts[id];
        scripts[id] = { ...(cur || { id, createdAt: Date.now() }), title: cur?.title || "", body: "", deleted: true, updatedAt: Date.now() };
        save();
        return send(res, 200, { ok: true });
      }
    }
    return send(res, 404, { error: "not found" });
  }

  // Static web editor
  let file = p === "/" ? "/index.html" : p;
  file = path.normalize(file).replace(/^(\.\.[\/\\])+/, "");
  const full = path.join(PUBLIC_DIR, file);
  if (!full.startsWith(PUBLIC_DIR)) { res.writeHead(403); return res.end(); }
  fs.readFile(full, (err, buf) => {
    if (err) {
      fs.readFile(path.join(PUBLIC_DIR, "index.html"), (e2, b2) => {
        if (e2) { res.writeHead(404); return res.end("not found"); }
        res.writeHead(200, { "Content-Type": MIME[".html"], "Cache-Control": "no-cache" });
        res.end(b2);
      });
      return;
    }
    res.writeHead(200, { "Content-Type": MIME[path.extname(full)] || "application/octet-stream", "Cache-Control": "no-cache" });
    res.end(buf);
  });
}).listen(PORT, () => console.log(`PRA Teleprompter on :${PORT} (data ${DATA_FILE})`));
