// Lee's voice for the chat-app's AI messages (call recap, daily check-in).
//
// Two pieces, each behind its own admin toggle:
//  1. Writing cache -- the same chunks_cache.json the CRM's AI agents use
//     (Lee's emails/docs, embedded), rebuilt every morning by GitHub Actions
//     in leeweiland/online-daily-video-email. Pulled once a day onto the
//     volume; for each message we retrieve the passages closest to the call
//     transcript / chat and hand them to the model as voice examples.
//  2. Humanizer -- the /humanizer skill's banned words and patterns plus
//     Lee's chat-relevant voice rules (skills/email/voice_profile.md).
import { readFileSync, writeFileSync, existsSync } from "fs";
import { join } from "path";

const CACHE_REPO = "leeweiland/online-daily-video-email";
const SYNC_INTERVAL_MS = 24 * 60 * 60 * 1000;
const EMBED_MODEL = "text-embedding-3-small";
const EMBED_DIMS = 512;

let dataDir = null;
let memo = null;       // { mtimeKey, chunks }
let syncing = null;

const cachePath = () => join(dataDir, "voice_chunks_cache.json");
const statePath = () => join(dataDir, "voice_cache_sync_state.json");

export function initVoiceCache(dir) {
  dataDir = dir;
  syncVoiceCacheIfDue().catch(() => {});
  setInterval(() => syncVoiceCacheIfDue().catch(() => {}), 60 * 60 * 1000);
}

export async function syncVoiceCacheIfDue() {
  if (!dataDir || syncing) return syncing;
  let state = {};
  try { state = JSON.parse(readFileSync(statePath(), "utf8")); } catch {}
  if (existsSync(cachePath()) && state.lastSyncAt && Date.now() - new Date(state.lastSyncAt).getTime() < SYNC_INTERVAL_MS) return;
  if (!process.env.GITHUB_TOKEN) { console.error("[voice-cache] GITHUB_TOKEN not set, skipping sync"); return; }
  syncing = (async () => {
    try {
      const res = await fetch(`https://api.github.com/repos/${CACHE_REPO}/contents/chunks_cache.json`, {
        headers: { Authorization: `token ${process.env.GITHUB_TOKEN}`, Accept: "application/vnd.github.v3.raw" },
      });
      if (!res.ok) throw new Error(`GitHub fetch ${res.status}`);
      const buf = Buffer.from(await res.arrayBuffer());
      JSON.parse(buf.toString("utf8")); // never write a half/garbled file over a good one
      writeFileSync(cachePath(), buf);
      writeFileSync(statePath(), JSON.stringify({ lastSyncAt: new Date().toISOString() }));
      memo = null;
      console.log(`[voice-cache] refreshed (${(buf.length / 1e6).toFixed(1)}MB)`);
    } catch (e) {
      console.error("[voice-cache] sync failed:", e.message);
    } finally { syncing = null; }
  })();
  return syncing;
}

function loadChunks() {
  if (memo) return memo;
  if (!dataDir || !existsSync(cachePath())) return null;
  const raw = JSON.parse(readFileSync(cachePath(), "utf8"));
  // Short-ish passages only: a few sentences of Lee reads as voice; a
  // 1,500-word sales letter just drags the model toward pitching.
  memo = (raw.chunks || []).filter(c => c.text && c.embedding && c.text.length >= 80);
  return memo;
}

async function embed(text) {
  const res = await fetch("https://api.openai.com/v1/embeddings", {
    method: "POST",
    headers: { Authorization: `Bearer ${process.env.OPENAI_API_KEY}`, "Content-Type": "application/json" },
    body: JSON.stringify({ model: EMBED_MODEL, input: text.slice(0, 8000), dimensions: EMBED_DIMS }),
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error?.message || `embed ${res.status}`);
  return data.data[0].embedding;
}

function cosine(a, b) {
  let dot = 0, na = 0, nb = 0;
  for (let i = 0; i < a.length; i++) { dot += a[i] * b[i]; na += a[i] * a[i]; nb += b[i] * b[i]; }
  return na && nb ? dot / (Math.sqrt(na) * Math.sqrt(nb)) : 0;
}

// Top passages of Lee's own writing nearest the query, trimmed to a few
// hundred characters each. [] when the cache isn't there yet or anything fails.
export async function retrieveVoiceExamples(query, topN = 5) {
  try {
    const chunks = loadChunks();
    if (!chunks?.length || !query?.trim()) return [];
    const q = await embed(query);
    return chunks
      .map(c => ({ text: c.text, score: cosine(q, c.embedding) }))
      .sort((a, b) => b.score - a.score)
      .slice(0, topN)
      .map(c => c.text.replace(/\s+/g, " ").trim().slice(0, 600));
  } catch (e) {
    console.error("[voice-cache] retrieve failed:", e.message);
    return [];
  }
}

export const HUMANIZER_RULES = `WRITE LIKE A REAL PERSON, NOT AN AI:
- Never use: additionally, crucial, delve, enhance, fostering, garner, highlight, showcase, testament, underscore, pivotal, vibrant, journey, tapestry, landscape, intricate, robust, comprehensive, holistic, leverage, "it's important to", "not only... but", "it's not just".
- No hype or greeting-card lines: no "Fantastic job", "Amazing work", "Keep it up!", "You're doing great", "Your hard work is paying off", "your focus and determination", "progress will come with patience", "the future looks bright", "keep shining".
- No groups of three adjectives or three parallel phrases. No em dashes. No emojis. No bold. No exclamation point on every line.
- Don't restate the same praise twice in different words. Say each thing once, plainly, with the specific move, number or detail.
- Never mention that this came from a transcript, a recording, an AI or an automated system.`;

export const LEE_VOICE_RULES = `SOUND LIKE LEE WEILAND (head coach, Pacific Rim Athletics / Powerbatics), texting a student:
- Name the actual Skill, not effort words: "your Spindles were clean", "the Press Handstand is close", not "working on" / "trying" / "chasing". Capitalize Skill names the way he does (Handstand, Air Tracks, Spindles, V Stand, Muscle Up, Human Flag, Bridge).
- Plain, direct, casual. Short sentences. He uses ellipses ("And then...") and a CAPS word now and then for weight (NOW, EXACTLY, HUGE, TRULY).
- Words he actually uses: crushing it, nailing, the next level, step by step, weak links, Gameplan, Strength, Skill, and Sustainability, Body Mastery.
- Words he never uses: chasing, "here's the thing", "And honestly?", "Sound familiar?", cute one-word fragments.
- Copy his rhythm and wording from the examples of his writing below, but never copy their topics, offers, prices or calls to action into this message.`;

// Extra system-prompt text for one AI message. query = what the message is
// about (call transcript, recent chat); used to pick the nearest passages.
export async function voiceGuidance({ query, useVoice, humanize }) {
  const parts = [];
  if (useVoice) {
    parts.push(LEE_VOICE_RULES);
    const examples = await retrieveVoiceExamples(query);
    if (examples.length) parts.push("EXAMPLES OF LEE'S OWN WRITING (voice reference only):\n" + examples.map((t, i) => `${i + 1}. ${t}`).join("\n"));
  }
  if (humanize) parts.push(HUMANIZER_RULES);
  return parts.length ? "\n\n" + parts.join("\n\n") : "";
}

// Deterministic cleanup after generation: em dashes are the one tell the
// model keeps slipping in even when told not to.
export function scrubAiTells(text) {
  return String(text || "").replace(/\s*—\s*/g, ", ").replace(/,\s*,/g, ",");
}
