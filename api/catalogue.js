/*
 * GET /api/catalogue
 * Catalogue metadata for the model-finder form: refrigerants, rating
 * conditions and dataset status. Contains no AI and no secrets.
 */
const { DEFAULT_DATASET: d } = require("../lib/selection-engine");
const { aiEnabled } = require("../lib/ai-client");
const { send, handler } = require("../lib/http");

module.exports = handler(["GET"], async (_req, res) => {
  const records = d.models.flatMap((m) => m.performance);
  send(res, 200, {
    ok: true,
    title: d.title,
    source: d.source.document,
    pages: d.source.pages,
    refrigerants: d.refrigerants,
    ambient_temperatures_c: d.ambient_temperatures_c,
    sst_values_c: d.sst_values_c,
    units: d.models.length,
    records: records.length,
    verified_records: records.filter((r) => r.status === "verified").length,
    ai_enabled: aiEnabled(),
  });
});
