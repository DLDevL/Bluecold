/*
 * POST /api/assistant
 * Body: { text: "I need 6 kW at -10°C SST and 38°C ambient", context?: {capacity_kw, sst_c, ambient_c, refrigerant}, include_estimates? }
 *
 * Used by the Model Finder page and the site-wide chat.
 * 1. The natural-language parser extracts capacity, SST and ambient (AI when
 *    configured, deterministic rules otherwise). `context` carries the values
 *    from earlier chat messages, so a user can answer one value at a time.
 * 2. A model number in the text ("specs of R43/2GES-2Y?") returns that unit's
 *    catalogue data, and its rating at the current conditions if known.
 * 3. If capacity, SST or ambient is still missing or unclear, the reply asks
 *    for it and no selection is made.
 * 4. Otherwise the deterministic engine selects the unit and the explainer
 *    describes the result. The AI never chooses the unit.
 */
const { parseRequirements } = require("../lib/nl-parser");
const { selectModel, findUnits } = require("../lib/selection-engine");
const { explain } = require("../lib/explainer");
const { readJson, send, rateLimited, handler } = require("../lib/http");

function cleanContext(c) {
  if (!c || typeof c !== "object") return null;
  const out = {};
  for (const k of ["capacity_kw", "sst_c", "ambient_c"]) {
    const v = c[k];
    out[k] = v === null || v === undefined || v === "" || !Number.isFinite(Number(v)) ? null : Number(v);
  }
  out.refrigerant = typeof c.refrigerant === "string" ? c.refrigerant.slice(0, 20) : null;
  return out;
}

module.exports = handler(["POST"], async (req, res) => {
  const body = await readJson(req);
  const text = typeof body.text === "string" ? body.text.trim() : "";
  if (!text) return send(res, 422, { ok: false, error: "Please describe your requirement, e.g. \"6 kW at -10 °C SST and 38 °C ambient\"." });
  if (text.length > 1000) return send(res, 422, { ok: false, error: "Please keep the description under 1000 characters." });

  const useAI = !rateLimited(req, 20);
  const parse = await parseRequirements(text, { useAI, context: cleanContext(body.context) });
  const units = findUnits(text, { sst_c: parse.params.sst_c, ambient_c: parse.params.ambient_c });
  const complete = !parse.missing.length && !parse.ambiguities.length;

  if (!complete) {
    // a question about a specific model is answered even without a full requirement
    return send(res, 200, { ok: true, needs_clarification: units.length === 0, parse, units });
  }
  const result = selectModel(parse.params, { include_estimates: body.include_estimates === true });
  const explanation = await explain(result, { useAI });
  send(res, 200, { ok: true, needs_clarification: false, parse, units, result, explanation });
});
