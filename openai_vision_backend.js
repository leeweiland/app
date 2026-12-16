// openai_vision_backend.js — shared OpenAI call helper: forces structured
// output via a tool/function call (instead of parsing free text with a
// regex) and handles the refusal-detect-and-retry dance. Used by
// body_analysis_backend.js (body scans, always with a photo) and
// food_log_backend.js (food photo OR a plain text description -> the same
// calorie/macro estimate) so this scaffold exists exactly once.

const MODEL = "gpt-4o";

// A flat "I'm sorry, I can't assist with that" (or similar) sometimes comes
// back as a plain assistant reply instead of the requested tool call, even
// with careful framing -- this is the fallback detector for that case.
function looksLikeRefusal(text) {
  return /^\s*(i'?m sorry|i can'?t|i cannot|i'?m not able|i won'?t)/i.test(text || "");
}

// Same call on Claude, used when OpenAI errors (e.g. 2026-12-16 the OpenAI
// account ran out of credits and every meal log failed). Forced tool_choice
// isn't supported on this model, so the system prompt asks for the tool.
const FALLBACK_MODEL = "claude-sonnet-5-5";
async function callClaude(userPrompt, systemPrompt, tool, image, opts = {}) {
  const content = image
    ? [
        { type: "image", source: { type: "base64", media_type: image.mimeType, data: image.buffer.toString("base64") } },
        { type: "text", text: userPrompt },
      ]
    : userPrompt;
  const name = tool.function.name;
  const r = await fetch("https://api.anthropic.com/v1/messages", {
    method: "POST",
    headers: { "x-api-key": process.env.ANTHROPIC_API_KEY, "anthropic-version": "2023-06-01", "content-type": "application/json" },
    body: JSON.stringify({
      model: FALLBACK_MODEL,
      system: `${systemPrompt}\n\nAlways answer by calling the ${name} tool exactly once.`,
      messages: [{ role: "user", content }],
      tools: [{ name, description: tool.function.description || name, input_schema: tool.function.parameters }],
      tool_choice: { type: "auto" },
      max_tokens: Math.max(opts.maxTokens || 900, 900),
    }),
  });
  const d = await r.json();
  if (!r.ok) throw new Error(d.error?.message || "Claude request failed");
  const call = (d.content || []).find(c => c.type === "tool_use" && c.name === name && c.input && Object.keys(c.input).length);
  if (!call || looksLikeRefusal(JSON.stringify(call.input))) return { refused: true, args: null };
  return { refused: false, args: call.input };
}

async function callOnce(userPrompt, systemPrompt, tool, image, opts = {}) {
  try {
    return await callOpenAI(userPrompt, systemPrompt, tool, image, opts);
  } catch (e) {
    if (!process.env.ANTHROPIC_API_KEY) throw e;
    console.error("[ai] OpenAI failed, using Claude:", e.message);
    return callClaude(userPrompt, systemPrompt, tool, image, opts);
  }
}

async function callOpenAI(userPrompt, systemPrompt, tool, image, opts = {}) {
  const content = image
    ? [
        { type: "text", text: userPrompt },
        { type: "image_url", image_url: { url: `data:${image.mimeType};base64,${image.buffer.toString("base64")}` } },
      ]
    : userPrompt;
  const r = await fetch("https://api.openai.com/v1/chat/completions", {
    method: "POST",
    headers: { Authorization: `Bearer ${process.env.OPENAI_API_KEY}`, "Content-Type": "application/json" },
    body: JSON.stringify({
      model: opts.model || MODEL,
      messages: [
        { role: "system", content: systemPrompt },
        { role: "user", content },
      ],
      tools: [tool],
      tool_choice: { type: "function", function: { name: tool.function.name } },
      max_tokens: opts.maxTokens || 900,
      temperature: opts.temperature ?? 0.4,
    }),
  });
  const d = await r.json();
  if (!r.ok) throw new Error(d.error?.message || "OpenAI request failed");
  const msg = d.choices?.[0]?.message;
  const call = msg?.tool_calls?.[0];
  if (!call) {
    // Declined the tool call entirely and replied with plain text instead --
    // almost always a refusal.
    return { refused: true, args: null };
  }
  let args = null;
  try { args = JSON.parse(call.function.arguments); } catch { /* leave null */ }
  if (!args || looksLikeRefusal(JSON.stringify(args))) return { refused: true, args: null };
  return { refused: false, args };
}

// Runs the call, retrying once with extra reassurance appended to the user
// prompt if the model refuses the tool call, before giving up.
async function runWithRetry(userPrompt, systemPrompt, tool, image, reassurance, opts) {
  let result = await callOnce(userPrompt, systemPrompt, tool, image, opts);
  if (result.refused && reassurance) {
    result = await callOnce(`${userPrompt} ${reassurance}`, systemPrompt, tool, image, opts);
  }
  return result; // { refused, args }
}

export async function analyzeImageWithOpenAI({ imageBuffer, mimeType, systemPrompt, userPrompt, tool, reassurance }) {
  return runWithRetry(userPrompt, systemPrompt, tool, { buffer: imageBuffer, mimeType }, reassurance);
}

// Text-only variant (no image) -- e.g. a food-log entry logged by typed
// description instead of a photo. model/maxTokens/temperature are optional
// overrides (the protocol AI builder's admin settings use them).
export async function analyzeTextWithOpenAI({ systemPrompt, userPrompt, tool, reassurance, model, maxTokens, temperature }) {
  return runWithRetry(userPrompt, systemPrompt, tool, null, reassurance, { model, maxTokens, temperature });
}
