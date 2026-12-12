/*
 * Explanations for a selection result.
 *
 * templateExplanation(): deterministic, always available.
 * explain(): asks Claude to phrase the explanation in plain language from a
 * compact "facts" object built from the engine result. The reply is then
 * checked: every model number and every number it mentions must exist in the
 * facts. Anything else (an invented capacity, a model that was not part of the
 * result) makes us discard the AI text and use the template instead.
 */
const ai = require("./ai-client"); // referenced via the module object so tests can stub it

const fmt = (x) => (Number.isInteger(x) ? String(x) : String(Math.round(x * 100) / 100));

const NEEDS = { capacity_kw: (v) => `${fmt(v)} kW`, air_flow_m3h: (v) => `${fmt(v)} m3/hr air flow`, surface_area_m2: (v) => `${fmt(v)} m2 surface area` };

function requirement(result) {
  const { input } = result;
  const need = Object.keys(NEEDS).filter((k) => input[k] !== undefined).map((k) => NEEDS[k](input[k])).join(" and ");
  const at = [input.sst_c !== undefined && `${fmt(input.sst_c)} °C SST`, input.ambient_c !== undefined && `${fmt(input.ambient_c)} °C ambient`].filter(Boolean).join(" and ");
  const limits = [input.max_power_kw !== undefined && `at most ${fmt(input.max_power_kw)} kW power input`, input.max_sdt_c !== undefined && `at most ${fmt(input.max_sdt_c)} °C condensing SDT`].filter(Boolean).join(" and ");
  return `${need}${at ? ` at ${at}` : ""}${limits ? ` with ${limits}` : ""}${input.refrigerant ? ` (${input.refrigerant})` : ""}`;
}
const closestSmaller = (result) => result.rejected.find((x) => x.reason_code === "insufficient_capacity");

function templateExplanation(result) {
  if (result.status === "invalid_input" || result.status === "needs_input") return `The requirement could not be evaluated: ${result.errors.map((e) => e.message).join(" ")}`;
  const name = result.catalogue.label.toLowerCase();

  if (result.status === "no_match") {
    const lines = [`No suitable model was found in the available BLUECOLD ${name} catalogue for ${requirement(result)}.`];
    for (const r of result.no_match_reasons) lines.push(r.message + (r.suggestion ? ` ${r.suggestion}` : ""));
    lines.push("You can adjust the requirement or contact the BLUECOLD technical team for a custom selection.");
    return lines.join(" ");
  }

  const r = result.recommended, p = r.performance;
  const values = r.ratings.map((x) => `${fmt(x.value)} ${x.unit} (${x.margin_pct >= 0 ? "+" : ""}${fmt(x.margin_pct)}% over the requirement)`).join(" and ");
  const lines = [`For ${requirement(result)}, the smallest ${name} that meets the requirement is ${r.model}: ${values}.`];
  if (result.conditions) {
    const extra = [p.power_kw !== null && `${fmt(p.power_kw)} kW power input`, p.sdt_c !== null && `${fmt(p.sdt_c)} °C condensing SDT`].filter(Boolean).join(" and ");
    lines.push(`${p.status === "interpolated" ? "Interpolated" : "Rated"} at ${fmt(p.sst_c)} °C SST and ${fmt(p.ambient_c)} °C ambient${extra ? `, with ${extra}` : ""}.`);
  }
  const short = closestSmaller(result);
  if (short) lines.push(`The next smaller model, ${short.model}, does not reach it: ${short.reason}`);
  return lines.join(" ");
}

function facts(result) {
  const f = { product: result.catalogue.label, requirement: result.input, status: result.status, warnings: result.warnings.map((w) => w.message) };
  const brief = (c) => ({ model: c.model, ...c.performance, ratings: c.ratings });
  if (result.status === "recommended") {
    f.recommended = brief(result.recommended);
    f.alternatives = result.alternatives.map(brief);
    const short = closestSmaller(result);
    if (short) f.closest_smaller_model_rejected = { model: short.model, reason: short.reason };
  } else if (result.status === "no_match") {
    f.reasons = result.no_match_reasons.map((r) => ({ code: r.code, message: r.message, suggestion: r.suggestion || null }));
    if (result.largest_available) f.largest_available = brief(result.largest_available);
  }
  return f;
}

const SCHEMA = {
  type: "object",
  additionalProperties: false,
  required: ["explanation"],
  properties: { explanation: { type: "string", description: "2-4 plain-language sentences, at most 90 words." } },
};

const SYSTEM = `You explain the output of BLUECOLD's deterministic model selection engine to a customer or sales engineer.
Write 2-4 short, plain sentences (max 90 words). Use only the facts in the JSON you are given: do not add model numbers, capacities, temperatures, prices, delivery times or claims that are not in it, and do not round numbers differently. Say why the recommended unit was chosen (smallest model whose catalogue rating meets the requirement) and why the next smaller one was excluded. Mention every warning that affects the selection, such as interpolated values or a higher ambient rating being used. If there is no match, explain the reason and suggest adjusting the requirement or contacting the technical team. Never call an interpolated value a catalogue rating.`;

function allowedTokens(f) {
  const nums = new Set();
  const models = new Set();
  const walk = (v, key) => {
    if (v === null || v === undefined) return;
    if (typeof v === "number") { nums.add(fmt(v)); nums.add(fmt(Math.abs(v))); nums.add(String(Math.abs(v))); }
    else if (typeof v === "string") {
      if (key === "model") models.add(v);
      for (const m of v.match(/-?\d+(?:\.\d+)?/g) || []) { nums.add(fmt(Math.abs(Number(m)))); }
      for (const m of v.match(/R\d+\/[A-Z0-9.\-]+/g) || []) models.add(m.replace(/[.\-]+$/, ""));
    } else if (Array.isArray(v)) v.forEach((x) => walk(x, key));
    else if (typeof v === "object") for (const [k, x] of Object.entries(v)) walk(x, k);
  };
  walk(f);
  return { nums, models };
}

// anything shaped like a BLUECOLD model number, in any of the catalogues
const MODEL_LIKE = /\bR\d+\/[A-Za-z0-9.\-]+|\b(?:BWCI|BFZV?-?|BHN|BEC|BLC)[\s-]*(?:B[\s-]*)?\d[A-Za-z0-9./\-]*|\b\d{3,4}[A-Z]\.\d[A-Za-z0-9./\-]*/g;

function groundedCheck(text, f) {
  const { nums, models } = allowedTokens(f);
  let rest = text;
  for (const m of [...models].sort((a, b) => b.length - a.length)) rest = rest.split(m).join(" ");
  const unknown = rest.match(MODEL_LIKE);
  if (unknown) return `unknown model ${unknown[0]}`;
  rest = rest.replace(/R-?404a/gi, " ").replace(/\bm[23]\b/g, " ");
  for (const n of rest.match(/\d+(?:\.\d+)?/g) || []) {
    if (!nums.has(fmt(Number(n))) && !["1", "2", "3", "4"].includes(n)) return `number ${n} not in result`;
  }
  return null;
}

/**
 * @returns {Promise<{text:string, source:'ai'|'template', note?:string}>}
 */
async function explain(result, { useAI = true } = {}) {
  const template = templateExplanation(result);
  if (!useAI || !ai.aiEnabled() || result.status === "invalid_input" || result.status === "needs_input") return { text: template, source: "template" };
  try {
    const f = facts(result);
    const out = await ai.structuredCall({ system: SYSTEM, user: JSON.stringify(f), schema: SCHEMA, maxTokens: 1024 });
    const text = String(out.explanation || "").trim();
    const problem = !text ? "empty" : groundedCheck(text, f);
    if (problem) return { text: template, source: "template", note: `AI explanation discarded (${problem})` };
    return { text, source: "ai" };
  } catch (e) {
    return { text: template, source: "template", note: `AI unavailable (${e.message})` };
  }
}

module.exports = { explain, templateExplanation, groundedCheck, facts };
