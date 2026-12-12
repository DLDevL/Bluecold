/*
 * POST /api/assistant
 * Body: { text: "ammonia evaporator, 50 kW", catalogue?: "ammonia_evaporator", context?: <parse.params of the previous reply> }
 *
 * Used by the Model Finder page and the site-wide chat.
 * 1. The natural-language parser works out the product (catalogue) and the
 *    requirement (AI when configured, deterministic rules otherwise). `context`
 *    carries the values from earlier chat messages, so a user can answer one
 *    value at a time. `catalogue` is the one the user picked from the list;
 *    without it the product is worked out from the text.
 * 2. A model number in the text ("specs of R43/2GES-2Y?") returns that unit's
 *    catalogue data, and its rating at the current conditions if known.
 * 3. If the product or a required input is missing or unclear, the reply asks
 *    for it and no selection is made.
 * 4. Otherwise the deterministic engine selects the unit and the explainer
 *    describes the result. The AI never chooses the unit.
 */
const { parseRequirements, FIELDS } = require("../lib/nl-parser");
const { select, compactResult, findUnits } = require("../lib/selection-engine");
const { CATALOGUES } = require("../lib/catalogue-config");
const { explain } = require("../lib/explainer");
const { readJson, send, rateLimited, handler } = require("../lib/http");

function cleanContext(c) {
  if (!c || typeof c !== "object") return null;
  const out = { catalogue: typeof c.catalogue === "string" ? c.catalogue.slice(0, 40) : null, refrigerant: typeof c.refrigerant === "string" ? c.refrigerant.slice(0, 20) : null };
  for (const k of FIELDS) {
    const v = c[k];
    if (k === "family") out[k] = typeof v === "string" ? v.slice(0, 10) : null;
    else if (k === "electric_defrost") out[k] = typeof v === "boolean" ? v : null;
    else out[k] = v === null || v === undefined || v === "" || !Number.isFinite(Number(v)) ? null : Number(v);
  }
  return out;
}

module.exports = handler(["POST"], async (req, res) => {
  const body = await readJson(req);
  const text = typeof body.text === "string" ? body.text.trim() : "";
  if (!text) return send(res, 422, { ok: false, error: "Please describe your requirement, e.g. \"6 kW at -10 °C SST and 38 °C ambient\"." });
  if (text.length > 1000) return send(res, 422, { ok: false, error: "Please keep the description under 1000 characters." });

  const catalogue = body.catalogue || null;
  if (catalogue && !Object.hasOwn(CATALOGUES, catalogue)) return send(res, 422, { ok: false, error: `Unknown catalogue. Choose one of: ${Object.keys(CATALOGUES).join(", ")}.` });

  const useAI = !rateLimited(req, 20);
  const mentioned = await findUnits(text);
  const products = new Set(mentioned.map((u) => u.catalogue));
  const parse = await parseRequirements(text, { useAI, catalogue, context: cleanContext(body.context), catalogueHint: products.size === 1 ? [...products][0] : null });
  const units = mentioned.length ? await findUnits(text, parse.params) : [];
  // a question about a model ("is 871H.2 enough?") rather than a new requirement
  const about_model = units.length > 0 && parse.stated.every((k) => k === "catalogue");

  if (parse.missing.length || parse.ambiguities.length) {
    // a question about a specific model is answered even without a full requirement
    return send(res, 200, { ok: true, needs_clarification: units.length === 0, about_model, parse, units });
  }
  const result = await select(parse.params.catalogue, parse.params);
  const explanation = await explain(result, { useAI });
  send(res, 200, { ok: true, needs_clarification: false, about_model, parse, units, result: compactResult(result, units.map((u) => u.id)), explanation });
});
