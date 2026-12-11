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

function cond(input) {
  return `${fmt(input.capacity_kw)} kW at ${fmt(input.sst_c)} °C SST and ${fmt(input.ambient_c)} °C ambient (${input.refrigerant})`;
}

function templateExplanation(result) {
  const { input } = result;
  if (result.status === "invalid_input") return `The requirement could not be evaluated: ${result.errors.map((e) => e.message).join(" ")}`;

  if (result.status === "no_match") {
    const lines = [`No suitable model was found in the available BLUECOLD catalogue for ${cond(input)}.`];
    for (const r of result.no_match_reasons) lines.push(r.message + (r.suggestion ? ` ${r.suggestion}` : ""));
    if (result.estimates && result.estimates.length)
      lines.push(`An interpolated engineering estimate is available below. It is not verified catalogue performance and must be confirmed by the technical team.`);
    lines.push("You can adjust the requirement or contact the BLUECOLD technical team for a custom selection.");
    return lines.join(" ");
  }

  const r = result.recommended;
  const p = r.performance;
  const short = result.rejected.filter((x) => x.reason_code === "insufficient_capacity");
  const lines = [
    `For ${cond(input)}, the smallest catalogue unit that meets the requirement is ${r.model}.`,
    `At exactly these conditions the catalogue lists ${fmt(p.cooling_capacity_kw)} kW cooling capacity, ${fmt(p.power_input_kw)} kW power input and ${fmt(p.condensing_sdt_c)} °C condensing SDT, a margin of ${fmt(r.capacity_margin_kw)} kW (${fmt(r.capacity_margin_pct)}%) over the requirement.`,
  ];
  if (short.length) {
    const closest = short[0];
    lines.push(`${short.length} smaller unit${short.length > 1 ? "s were" : " was"} excluded because the verified capacity at this condition is below ${fmt(input.capacity_kw)} kW; the closest was ${closest.model} at ${fmt(closest.cooling_capacity_kw)} kW.`);
  }
  if (result.alternatives.length)
    lines.push(`${result.alternatives.length} larger unit${result.alternatives.length > 1 ? "s" : ""} also qualif${result.alternatives.length > 1 ? "y" : "ies"} and ${result.alternatives.length > 1 ? "are" : "is"} listed as alternatives.`);
  return lines.join(" ");
}

function facts(result) {
  const { input } = result;
  const f = { requirement: input, status: result.status };
  if (result.status === "recommended") {
    const r = result.recommended;
    f.recommended = { model: r.model, ...r.performance, capacity_margin_kw: r.capacity_margin_kw, capacity_margin_pct: r.capacity_margin_pct };
    f.alternatives = result.alternatives.slice(0, 3).map((a) => ({ model: a.model, cooling_capacity_kw: a.performance.cooling_capacity_kw, power_input_kw: a.performance.power_input_kw, capacity_margin_kw: a.capacity_margin_kw }));
    f.alternatives_count = result.alternatives.length;
    f.smaller_units_rejected = result.rejected.filter((x) => x.reason_code === "insufficient_capacity").slice(0, 3).map((x) => ({ model: x.model, cooling_capacity_kw: x.cooling_capacity_kw }));
    f.smaller_units_rejected_count = result.rejected.filter((x) => x.reason_code === "insufficient_capacity").length;
    f.units_without_data_at_condition = result.rejected.filter((x) => x.reason_code === "condition_not_rated").length;
    f.units_held_for_review = result.rejected.filter((x) => x.reason_code === "needs_review").length;
  } else if (result.status === "no_match") {
    f.reasons = result.no_match_reasons.map((r) => ({ code: r.code, message: r.message, suggestion: r.suggestion || null }));
  }
  return f;
}

const SCHEMA = {
  type: "object",
  additionalProperties: false,
  required: ["explanation"],
  properties: { explanation: { type: "string", description: "2-4 plain-language sentences, at most 90 words." } },
};

const SYSTEM = `You explain the output of BLUECOLD's deterministic condensing-unit selection engine to a customer or sales engineer.
Write 2-4 short, plain sentences (max 90 words). Use only the facts in the JSON you are given: do not add model numbers, capacities, temperatures, prices, delivery times or claims that are not in it, and do not round numbers differently. Say why the recommended unit was chosen (smallest unit whose verified catalogue capacity at the exact requested SST and ambient meets the requirement) and why smaller units were excluded. If there is no match, explain the reason and suggest adjusting the requirement or contacting the technical team. Never call an estimate verified.`;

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

function groundedCheck(text, f) {
  const { nums, models } = allowedTokens(f);
  for (const m of text.match(/R\d+\/[A-Za-z0-9.\-]+/g) || []) {
    if (!models.has(m.replace(/[.\-]+$/, ""))) return `unknown model ${m}`;
  }
  const textNoModels = text.replace(/R\d+\/[A-Za-z0-9.\-]+/g, " ").replace(/R-?404a/gi, " ");
  for (const n of textNoModels.match(/\d+(?:\.\d+)?/g) || []) {
    if (!nums.has(fmt(Number(n))) && !["1", "2", "3", "4"].includes(n)) return `number ${n} not in result`;
  }
  return null;
}

/**
 * @returns {Promise<{text:string, source:'ai'|'template', note?:string}>}
 */
async function explain(result, { useAI = true } = {}) {
  const template = templateExplanation(result);
  if (!useAI || !ai.aiEnabled() || result.status === "invalid_input") return { text: template, source: "template" };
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
