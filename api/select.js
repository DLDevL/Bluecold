/*
 * POST /api/select
 * Body: { capacity_kw, sst_c, ambient_c, refrigerant?, include_estimates?, ai_explanation? }
 *
 * Deterministic selection from the verified catalogue dataset. The response
 * contains the input conditions, the recommended unit with the performance
 * record at exactly those conditions, its specifications, alternative
 * qualifying units, rejected units with reasons, and whether the result is an
 * exact catalogue match.
 */
const { selectModel } = require("../lib/selection-engine");
const { explain } = require("../lib/explainer");
const { readJson, send, rateLimited, handler } = require("../lib/http");

module.exports = handler(["POST"], async (req, res) => {
  const body = await readJson(req);
  const result = selectModel(
    { capacity_kw: body.capacity_kw, sst_c: body.sst_c, ambient_c: body.ambient_c, refrigerant: body.refrigerant },
    { include_estimates: body.include_estimates === true }
  );
  const useAI = body.ai_explanation !== false && !rateLimited(req);
  const explanation = await explain(result, { useAI });
  send(res, result.status === "invalid_input" ? 422 : 200, { ok: result.status !== "invalid_input", result, explanation });
});
