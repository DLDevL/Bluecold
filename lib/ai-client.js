/*
 * Thin wrapper around the Anthropic SDK. The AI is optional: when no
 * credential is configured (ANTHROPIC_API_KEY), or a call fails, callers fall
 * back to deterministic code. The AI never sees or produces catalogue numbers
 * that the selection engine has not already computed.
 */
const Anthropic = require("@anthropic-ai/sdk");

const MODEL = process.env.ANTHROPIC_MODEL || "claude-opus-5-5";
const TIMEOUT_MS = Number(process.env.ANTHROPIC_TIMEOUT_MS || 20000);

let client = null;
function aiEnabled() {
  return Boolean(process.env.ANTHROPIC_API_KEY) && process.env.AI_DISABLED !== "1";
}
function getClient() {
  if (!client) client = new Anthropic({ apiKey: process.env.ANTHROPIC_API_KEY, timeout: TIMEOUT_MS, maxRetries: 1 });
  return client;
}

/**
 * One structured-output call. Returns the parsed JSON object, or throws.
 * `schema` is a JSON schema (object, additionalProperties:false).
 */
async function structuredCall({ system, user, schema, maxTokens = 1024 }) {
  const response = await getClient().beta.messages.create({
    model: MODEL,
    max_tokens: maxTokens,
    // Server-side fallback: if the model declines, the API retries on a fallback model.
    betas: ["server-side-fallback-2026-07-01"],
    fallbacks: "default",
    output_config: { effort: "low", format: { type: "json_schema", schema } },
    system,
    messages: [{ role: "user", content: user }],
  });
  if (response.stop_reason === "refusal") throw new Error("model declined the request");
  if (response.stop_reason === "max_tokens") throw new Error("model output truncated");
  const text = response.content.filter((b) => b.type === "text").map((b) => b.text).join("");
  return JSON.parse(text);
}

module.exports = { aiEnabled, structuredCall, MODEL };
