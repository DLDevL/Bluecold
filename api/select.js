/*
 * POST /api/select
 * Body: { catalogue, capacity_kw, sst_c, ambient_c, air_flow_m3h, surface_area_m2,
 *         family, electric_defrost, min_air_throw_m, max_length_mm, max_width_mm,
 *         max_height_mm, max_power_kw, max_sdt_c, refrigerant, ai_explanation? }
 *
 * Which inputs are required depends on the catalogue (see GET /api/catalogue).
 * Deterministic selection from the Excel catalogues. The response contains the
 * recommended model with its value at the operating point, margin and full
 * specifications, the next two larger models, rejected models with reasons,
 * and warnings (interpolated SST, ambient rounded up, catalogue misprints).
 */
const { select, compactResult, CATALOGUES } = require("../lib/selection-engine");
const { explain } = require("../lib/explainer");
const { readJson, send, rateLimited, handler } = require("../lib/http");

module.exports = handler(["POST"], async (req, res) => {
  const body = await readJson(req);
  // links made before the other catalogues existed carry only capacity, SST and ambient
  const id = body.catalogue || (body.ambient_c ? "air_cooled" : null);
  if (!id || !Object.hasOwn(CATALOGUES, id)) return send(res, 422, { ok: false, error: `Please choose a product: ${Object.keys(CATALOGUES).join(", ")}.` });
  const result = await select(id, body);
  const ok = !result.errors;
  const useAI = body.ai_explanation !== false && !rateLimited(req);
  const explanation = await explain(result, { useAI });
  send(res, ok ? 200 : 422, { ok, result: compactResult(result), explanation });
});
