// Link previews for chat messages (Lee 2026-12-03: "links need to show
// preview"). Given a URL, returns { url, title, description, image, siteName }
// the way WhatsApp/iMessage unfurl a link. YouTube uses oEmbed (exact title +
// channel); everything else reads the page's og:/twitter: tags. Results are
// cached in memory; private/LAN hosts are refused so the server can't be used
// to probe its own network.
import { lookup } from "dns/promises";
import { isIP } from "net";
import { shopPreview, isShopUrl } from "./shop_preview.js";

const CACHE = new Map(); // url -> { at, data }
const TTL_MS = 12 * 60 * 60 * 1000;
const MAX_CACHE = 1000;
const MAX_BYTES = 600 * 1024;

const YT_RE = /(?:youtu\.be\/|youtube\.com\/(?:watch\?(?:[^#\s]*&)?v=|shorts\/|live\/|embed\/))([\w-]{11})/;

function isPrivateIp(ip) {
  if (isIP(ip) === 6) {
    const l = ip.toLowerCase();
    if (l === "::1" || l === "::" || l.startsWith("fc") || l.startsWith("fd") || l.startsWith("fe80")) return true;
    const m = l.match(/::ffff:(\d+\.\d+\.\d+\.\d+)$/);
    return m ? isPrivateIp(m[1]) : false;
  }
  const [a, b] = ip.split(".").map(Number);
  return a === 10 || a === 127 || a === 0 || (a === 169 && b === 254) || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168) || (a === 100 && b >= 64 && b <= 127) || a >= 224;
}

async function assertPublicHost(hostname) {
  if (/^(localhost|.*\.local|.*\.internal|.*\.railway\.internal)$/i.test(hostname)) throw new Error("private host");
  const addrs = isIP(hostname) ? [{ address: hostname }] : await lookup(hostname, { all: true });
  if (!addrs.length || addrs.some(a => isPrivateIp(a.address))) throw new Error("private host");
}

function decodeEntities(s) {
  return String(s || "")
    .replace(/&#(\d+);/g, (m, n) => String.fromCodePoint(+n))
    .replace(/&#x([0-9a-f]+);/gi, (m, n) => String.fromCodePoint(parseInt(n, 16)))
    .replace(/&quot;/g, '"').replace(/&#39;|&apos;/g, "'").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&nbsp;/g, " ").replace(/&amp;/g, "&")
    .replace(/\s+/g, " ").trim();
}

function metaContent(html, keys) {
  for (const key of keys) {
    const k = key.replace(/[.:]/g, m => "\\" + m);
    const re1 = new RegExp(`<meta[^>]+(?:property|name)=["']${k}["'][^>]*content=["']([^"']*)["']`, "i");
    const re2 = new RegExp(`<meta[^>]+content=["']([^"']*)["'][^>]*(?:property|name)=["']${k}["']`, "i");
    const m = html.match(re1) || html.match(re2);
    if (m && m[1].trim()) return decodeEntities(m[1]);
  }
  return "";
}

async function fetchText(url, signal) {
  let current = url;
  for (let hop = 0; hop < 5; hop++) {
    const u = new URL(current);
    if (!/^https?:$/.test(u.protocol)) throw new Error("bad protocol");
    await assertPublicHost(u.hostname);
    const res = await fetch(current, {
      redirect: "manual", signal,
      headers: { "user-agent": "Mozilla/5.0 (compatible; PRAChatLinkPreview/1.0; +facebookexternalhit/1.1)", accept: "text/html,application/xhtml+xml" },
    });
    if (res.status >= 300 && res.status < 400 && res.headers.get("location")) {
      current = new URL(res.headers.get("location"), current).href;
      continue;
    }
    if (!res.ok) throw new Error("HTTP " + res.status);
    const ct = res.headers.get("content-type") || "";
    if (/^image\//i.test(ct)) { res.body?.cancel?.(); return { finalUrl: current, html: "", image: current }; }
    if (!/html/i.test(ct)) { res.body?.cancel?.(); return { finalUrl: current, html: "" }; }
    const reader = res.body.getReader();
    const chunks = []; let total = 0;
    while (total < MAX_BYTES) {
      const { done, value } = await reader.read();
      if (done) break;
      chunks.push(value); total += value.length;
      // og tags live in <head>; stop once it's closed.
      if (Buffer.concat(chunks).toString("utf8").includes("</head>")) break;
    }
    reader.cancel().catch(() => {});
    return { finalUrl: current, html: Buffer.concat(chunks).toString("utf8") };
  }
  throw new Error("too many redirects");
}

async function youtubePreview(url, id, signal) {
  const data = { url, siteName: "YouTube", title: "", description: "", image: `https://i.ytimg.com/vi/${id}/hqdefault.jpg`, youtubeId: id };
  try {
    const r = await fetch(`https://www.youtube.com/oembed?format=json&url=${encodeURIComponent("https://www.youtube.com/watch?v=" + id)}`, { signal });
    if (r.ok) { const j = await r.json(); data.title = j.title || ""; data.description = j.author_name || ""; }
  } catch {}
  return data;
}

export async function getLinkPreview(rawUrl) {
  const url = String(rawUrl || "").trim();
  if (!/^https?:\/\//i.test(url) || url.length > 2000) throw new Error("bad url");
  const hit = CACHE.get(url);
  if (hit && Date.now() - hit.at < TTL_MS) return hit.data;

  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 6000);
  let data;
  try {
    const yt = url.match(YT_RE);
    const u = new URL(url);
    // Shop links: the item's own photo, not the /shop page's fixed card.
    const card = isShopUrl(u) || (/^\/go\/shop\/?$/.test(u.pathname) && /\.up\.railway\.app$/.test(u.hostname)) ? await shopPreview(u.searchParams) : null;
    if (yt) data = await youtubePreview(url, yt[1], ctrl.signal);
    else if (card) data = { url, siteName: "Pacific Rim Athletics", title: card.title, description: card.description, image: card.image };
    else {
      // The website's /online-enrolled?s=<slug> is one page for every quiz and
      // homework; its short link gives that page's own title and picture.
      const saved = /(^|\.)pacificrimathletics\.com$/i.test(u.hostname) && /^\/online-enrolled\/?$/.test(u.pathname) && u.searchParams.get("s");
      const { finalUrl, html, image: directImage } = await fetchText(saved ? `https://go.pacificrimathletics.com/p/${encodeURIComponent(saved)}` : url, ctrl.signal);
      const host = new URL(finalUrl).hostname.replace(/^www\./, "");
      let image = directImage || metaContent(html, ["og:image:secure_url", "og:image", "twitter:image", "twitter:image:src"]);
      if (image) { try { image = new URL(image, finalUrl).href; } catch { image = ""; } }
      const titleTag = (html.match(/<title[^>]*>([\s\S]*?)<\/title>/i) || [])[1];
      data = {
        url,
        siteName: metaContent(html, ["og:site_name", "application-name"]) || host,
        title: metaContent(html, ["og:title", "twitter:title"]) || decodeEntities(titleTag) || "",
        description: metaContent(html, ["og:description", "twitter:description", "description"]).slice(0, 300),
        image: /^https?:\/\//i.test(image) ? image : "",
      };
    }
  } finally { clearTimeout(timer); }

  if (CACHE.size >= MAX_CACHE) CACHE.delete(CACHE.keys().next().value);
  CACHE.set(url, { at: Date.now(), data });
  return data;
}
