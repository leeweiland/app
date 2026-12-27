// framer_call_page.js -- reads a call / booking page off the live website and
// returns just its content (text, videos, calendar, photos, reviews) in page
// order, so a protocol's "Book My ..." button can open it inside the protocol
// (Lee, 2026-12-27). Nothing about the pages is kept here: publish a change in
// Framer and the next open shows it. Used by GET /api/chat/call-page?path=/...
import { JSDOM } from "jsdom";
import { readFileSync, writeFileSync, mkdirSync } from "fs";
import { join, dirname } from "path";
import { fileURLToPath } from "url";

const SITE = "https://www.pacificrimathletics.com";
export const CALL_PAGE_RE = /^\/[a-z0-9-]+-(?:call|booking)$/;
const FRESH_MS = 20 * 1000; // after this, ask Framer whether the page changed
const cache = new Map(); // path -> { at, etag, data }
const inflight = new Map();

const get = (url, headers = {}) => fetch(url, { headers, signal: AbortSignal.timeout(10000) });
const clean = (s) => String(s || "").replace(/[\u200b-\u200d\ufeff]/g, "").replace(/\u00a0/g, " ").replace(/[ \t]+/g, " ").replace(/ *\n */g, "\n").trim();

// The page HTML holds every screen size at once; keep only the desktop copy.
function dropOtherSizes(html, doc) {
  const hidden = new Set();
  for (const m of html.matchAll(/@media\s*\(min-width:\s*\d+px\)\s*\{\s*\.(hidden-[\w-]+)\s*\{\s*display:\s*none/g)) hidden.add(m[1]);
  for (const c of hidden) doc.querySelectorAll("." + c + ".ssr-variant").forEach(e => e.remove());
}

// The calendar's address and "loads after video" seconds are settings on the
// Framer component; they live in the page's script, not in its HTML.
async function readCalendar(html) {
  const urls = [...new Set(html.match(/https:\/\/framerusercontent\.com\/sites\/[^"'\s)]+\.mjs/g) || [])];
  const files = await Promise.all(urls.map(u => get(u).then(r => (r.ok ? r.text() : "")).catch(() => "")));
  let fallback = "", seconds = 0;
  for (const js of files) {
    const m = /videoSeconds:(\d+)/.exec(js);
    if (m) {
      const near = js.slice(Math.max(0, m.index - 500), m.index + 300);
      const u = /\burl:[`"'](https:\/\/[^`"']+\/book\/[^`"']+)[`"']/.exec(near);
      if (u) return { url: u[1], seconds: Number(m[1]) };
      seconds = Number(m[1]);
    }
    const d = /\burl:\w+=[`"'](https:\/\/[^`"']+\/book\/[^`"']+)[`"']/.exec(js);
    if (d) fallback = d[1];
  }
  return fallback ? { url: fallback, seconds } : null;
}

export function parseCallPage(html, cal) {
  const slim = html.replace(/<script[\s\S]*?<\/script>/g, "").replace(/<style[\s\S]*?<\/style>/g, "").replace(/<svg[\s\S]*?<\/svg>/g, "");
  const doc = new JSDOM(slim).window.document;
  dropOtherSizes(html, doc);
  // Sale bar, logo and copyright are the site's layout, next to the page itself:
  // walk down while one child holds nearly everything, then take the biggest one.
  const weight = (e) => e.querySelectorAll("img").length * 50 + e.textContent.length;
  let root = doc.querySelector("#main") || doc.body;
  while (root.children.length) {
    const big = [...root.children].sort((a, b) => weight(b) - weight(a))[0];
    if (root.querySelector(':scope > [data-framer-name="Copyright"], :scope > [data-framer-name="Logo"]')) { root = big; break; }
    if (root.children.length > 1 && weight(big) < weight(root) * 0.9) break;
    root = big;
  }
  const out = [];
  let calDone = false;
  const lineText = (el) => { el.querySelectorAll("br").forEach(b => b.replaceWith("\n")); return clean(el.textContent); };
  const richText = (el) => {
    const name = el.getAttribute("data-framer-name") || "";
    const kids = [...el.children].length ? [...el.children] : [el];
    const heading = kids.some(k => /^H[1-3]$/.test(k.tagName)) || /^(H\d|Headline)/i.test(name);
    for (const k of kids) {
      const text = lineText(k);
      if (!text) continue;
      const isH = /^H[1-3]$/.test(k.tagName) || /^(H\d|Headline)/i.test(name);
      out.push({ t: isH ? "h" : /^label/i.test(name) ? "label" : "p", text, ...(isH && /^H\d/i.test(name) ? { line: true } : {}), ...(!isH && !heading && !name ? { cap: true } : {}) });
    }
  };
  const walk = (el) => {
    const name = el.getAttribute("data-framer-name") || "";
    if (/^(Background|Logo|Copyright)$/.test(name) || /^(FOOTER|NAV|NOSCRIPT)$/.test(el.tagName)) return;
    if (name === "Calendar") {
      if (cal && !calDone) { calDone = true; out.push({ t: "cal", url: cal.url, seconds: cal.seconds, wait: clean(el.textContent) }); }
      return;
    }
    if (el.getAttribute("data-framer-component-type") === "RichTextContainer") return richText(el);
    if (el.tagName === "IMG") {
      const src = el.getAttribute("src") || "";
      const yt = /(?:i\.ytimg\.com|img\.youtube\.com)\/vi\/([\w-]{11})/.exec(src);
      if (yt) out.push({ t: "yt", id: yt[1] });
      else if (/^https:\/\/framerusercontent\.com\/images\//.test(src)) {
        const u = new URL(src), w = Number(u.searchParams.get("width")) || 0, h = Number(u.searchParams.get("height")) || 0;
        out.push({ t: "img", src: u.origin + u.pathname + (Math.max(w, h) > 1400 ? "?scale-down-to=1400" : ""), w, h, alt: clean(el.getAttribute("alt")) });
      }
      return;
    }
    if (el.tagName === "IFRAME") {
      const yt = /youtube(?:-nocookie)?\.com\/embed\/([\w-]{11})/.exec(el.getAttribute("src") || "");
      if (yt) out.push({ t: "yt", id: yt[1] });
      return;
    }
    for (const c of [...el.children]) walk(c);
  };
  walk(root);
  if (cal && !calDone) { const i = out.findIndex(b => b.t === "yt"); out.splice(i + 1, 0, { t: "cal", url: cal.url, seconds: cal.seconds, wait: "" }); }

  // A headline split over layers ("BOOK YOUR FREE" / "BODY MASTERY CALL") is one
  // heading; the text right above a video or photo is its caption.
  const blocks = [];
  for (const b of out) {
    const last = blocks[blocks.length - 1];
    if (b.t === "h" && b.line && last && last.t === "h" && last.line) last.text += "\n" + b.text;
    else blocks.push(b);
  }
  // "Trusted by 5,000+..." under a heading, before the first story's own caption, is plain text.
  blocks.forEach((b, i) => { if (b.cap && blocks[i - 1]?.t === "h" && blocks[i + 1]?.cap) b.cap = false; });
  let media = false;
  for (let i = blocks.length - 1; i >= 0; i--) {
    const b = blocks[i];
    if (b.t === "yt" || b.t === "img") media = true;
    else if (b.t === "p" && b.cap && media) b.t = "cap";
    else media = false;
    delete b.cap; delete b.line;
  }
  return blocks;
}

// Last good copy on disk too: a restart right after a publish still has one.
const DIR = join(process.env.RAILWAY_VOLUME_MOUNT_PATH || dirname(fileURLToPath(import.meta.url)), "call_pages");
const diskFile = (path) => join(DIR, path.slice(1) + ".json");

async function fetchPage(path, old) {
  const r = await get(SITE + path, old && old.etag ? { "If-None-Match": old.etag } : {});
  const etag = r.headers.get("etag") || "";
  if (old && (r.status === 304 || (etag && etag === old.etag))) { r.body?.cancel().catch(() => {}); return { ...old, at: Date.now() }; }
  if (!r.ok) throw new Error("website answered " + r.status);
  const html = await r.text();
  const blocks = parseCallPage(html, await readCalendar(html));
  // For a few seconds after a publish Framer serves an empty shell of the page.
  if (!blocks.some(b => b.t === "cal") || !blocks.some(b => b.t === "h")) throw new Error("page has no content yet");
  return { at: Date.now(), etag, data: { path, url: SITE + path, blocks } };
}
async function load(path) {
  let old = cache.get(path);
  if (old && Date.now() - old.at < FRESH_MS) return old.data;
  if (!old) { try { old = JSON.parse(readFileSync(diskFile(path), "utf8")); } catch {} }
  for (let left = old ? 0 : 3; ; left--) {
    try {
      const next = await fetchPage(path, old);
      cache.set(path, next);
      if (!old || next.etag !== old.etag) { try { mkdirSync(DIR, { recursive: true }); writeFileSync(diskFile(path), JSON.stringify(next)); } catch (e) { console.error("[call-page] save:", e.message); } }
      return next.data;
    } catch (e) {
      console.error(`[call-page] ${path}: ${e.message}`);
      if (old) return old.data; // the last good copy beats an error
      if (left <= 0) throw e;
      await new Promise(r => setTimeout(r, 2000));
    }
  }
}

export function getCallPage(path) {
  if (!inflight.has(path)) inflight.set(path, load(path).finally(() => inflight.delete(path)));
  return inflight.get(path);
}
