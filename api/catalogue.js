/*
 * GET /api/catalogue
 * What the model-finder form needs to know about each catalogue: required
 * inputs, optional filters and rating conditions, read from the Excel files.
 * Contains no AI and no secrets.
 */
const { loadAll } = require("../lib/catalogue-loader");
const { aiEnabled } = require("../lib/ai-client");
const { send, handler } = require("../lib/http");

module.exports = handler(["GET"], async (_req, res) => {
  const all = await loadAll();
  send(res, 200, {
    ok: true,
    catalogues: all.map((c) => ({
      id: c.id, label: c.label, title: c.title, source: c.file,
      required: c.config.required, metrics: c.config.metrics, filters: c.config.filters, families: c.config.families || [],
      refrigerant: c.refrigerant, ambient_temperatures_c: c.ambients, sst_values_c: c.ssts, models: c.units.length,
    })),
    ai_enabled: aiEnabled(),
  });
});
