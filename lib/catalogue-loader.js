/*
 * Reads the Excel catalogues at run time and normalises each one into
 *   units:   one entry per catalogue model, with its full specifications
 *   records: a common long-format table, one row per model and rating point:
 *            { catalogue, unit_id, model, rating_condition: {ambient_c, sst_c} | null,
 *              capacity_kw, air_flow_m3h, surface_area_m2, power_kw, sdt_c,
 *              specs, source_page, status, flags }
 *
 * A workbook is parsed again whenever the file on disk changes.
 */
const fs = require("fs");
const path = require("path");
const { default: readExcel } = require("read-excel-file/node");
const { CATALOGUES, CATALOGUE_DIR, SUSPECT_POINTS } = require("./catalogue-config");

class CatalogueError extends Error {
  constructor(message) { super(message); this.name = "CatalogueError"; this.expose = true; }
}

// ---------------------------------------------------------------- cells
const clean = (v) => (typeof v === "string" ? v.replace(/\s+/g, " ").trim() : v);
const blank = (v) => v === null || v === undefined || clean(v) === "";
// like pd.to_numeric(errors="coerce"): a number, or null for any other text
function toNum(v) {
  if (typeof v === "number") return Number.isFinite(v) ? v : null;
  return typeof v === "string" && /^[-+]?\d*\.?\d+$/.test(v.trim()) ? Number(v.trim()) : null;
}
// first number in a text cell: "30 °C" -> 30, "12mX2" -> 12
function leadNum(v) {
  const m = typeof v === "string" ? v.trim().match(/^[-+]?\d+(?:\.\d+)?/) : null;
  return m ? Number(m[0]) : toNum(v);
}
// a weight or dimension of 0 is a missing value, not a measurement
const positive = (v) => { const x = toNum(v); return x > 0 ? x : null; };

const HEADER = 2; // row 3

async function readTable(id, cfg, file) {
  let sheets;
  try { sheets = await readExcel(file); } catch (e) {
    throw new CatalogueError(`The ${cfg.label} catalogue file (${cfg.file}) could not be read: ${e.message}`);
  }
  const sheet = sheets.find((s) => s.sheet === cfg.sheet);
  if (!sheet) throw new CatalogueError(`Sheet "${cfg.sheet}" was not found in ${cfg.file}.`);
  const rows = sheet.data;
  const header = (rows[HEADER] || []).map(clean);
  const col = {};
  for (const [key, name] of Object.entries(cfg.columns)) {
    col[key] = header.indexOf(name);
    if (col[key] === -1) throw new CatalogueError(`Column "${name}" was not found in ${cfg.file}.`);
  }
  const start = HEADER + (cfg.layout === "rated" ? 2 : 1);
  const data = [];
  for (let i = start; i < rows.length && !blank(rows[i][0]); i++) data.push(rows[i]); // the notes follow an empty row
  if (!data.length) throw new CatalogueError(`No data rows were found in ${cfg.file}.`);
  return { title: clean(rows[0][0]) || cfg.label, header, sub: rows[HEADER + 1] || [], col, data };
}

function specsOf(row, header, skip) {
  const out = {};
  header.forEach((h, c) => { if (h && !skip.has(c)) out[h] = blank(row[c]) ? null : clean(row[c]); });
  return out;
}

function makeUnit(id, row, t, skip, seq) {
  const { col, header } = t;
  const model = clean(String(row[col.model]));
  const page = col.page === undefined || blank(row[col.page]) ? null : clean(row[col.page]);
  const specs = specsOf(row, header, skip);
  const unit = { id: `${id}:${model}#${page ?? "-"}-${seq}`, catalogue: id, model, source_page: page, specs, notes: [], variant: null, excluded: null };
  for (const k of ["weight_kg", "length_mm", "width_mm", "height_mm"]) {
    unit[k] = positive(row[col[k]]);
    if (unit[k] === null) specs[header[col[k]]] = null;
  }
  return unit;
}

// ---------------------------------------------------------------- condensing units (ambient x SST ratings)
const PARAMETERS = { "cooling capacity": "capacity_kw", "power input": "power_kw", "condensing sdt": "sdt_c" };

function loadRated(id, cfg, t) {
  const { col, header, sub, data } = t;
  // the SST columns run from the column after the parameter up to the first specification column
  const sst = [];
  for (let c = col.parameter + 1; c < header.length && toNum(sub[c]) !== null; c++) sst.push({ c, value: toNum(sub[c]) });
  if (!sst.length) throw new CatalogueError(`No evaporating temperature (SST) columns were found in row 4 of ${cfg.file}.`);
  const skip = new Set([col.model, col.ambient, col.parameter, ...(col.page === undefined ? [] : [col.page]), ...sst.map((s) => s.c)]);

  const units = [], records = [];
  let unit = null, seen = null, points = null;
  for (const row of data) {
    const model = clean(String(row[col.model]));
    const ambient = leadNum(row[col.ambient]);
    const field = PARAMETERS[String(clean(row[col.parameter])).toLowerCase()];
    if (!field || ambient === null) throw new CatalogueError(`Unexpected row for ${model} in ${cfg.file}: "${row[col.ambient]}" / "${row[col.parameter]}".`);
    const key = `${ambient}|${field}`;
    // the same ambient + parameter again means a second unit printed with the same model number
    if (!unit || unit.model !== model || seen.has(key)) {
      unit = makeUnit(id, row, t, skip, units.filter((u) => u.model === model).length + 1);
      units.push(unit); seen = new Set(); points = new Map();
    }
    seen.add(key);
    for (const s of sst) {
      const v = toNum(row[s.c]);
      if (v === null) continue;
      const k = `${ambient}|${s.value}`;
      if (!points.has(k)) {
        const rec = { catalogue: id, unit_id: unit.id, model, rating_condition: { ambient_c: ambient, sst_c: s.value }, capacity_kw: null, air_flow_m3h: null, surface_area_m2: null, power_kw: null, sdt_c: null, specs: unit.specs, source_page: unit.source_page, status: "ok", flags: [] };
        points.set(k, rec); records.push(rec);
      }
      points.get(k)[field] = v;
    }
  }
  const usable = records.filter((r) => r.capacity_kw !== null);
  return { units, records: usable, ambients: [...new Set(usable.map((r) => r.rating_condition.ambient_c))].sort((a, b) => a - b), ssts: sst.map((s) => s.value).sort((a, b) => b - a) };
}

// points that contradict their neighbours in the same unit
function flagSuspects(units, records) {
  const pct = (x) => `${Math.round(x * 100) / 100} kW`;
  for (const u of units) {
    const recs = records.filter((r) => r.unit_id === u.id && r.status === "ok");
    for (const r of recs) {
      const { ambient_c, sst_c } = r.rating_condition;
      const cooler = recs.filter((x) => x.rating_condition.sst_c === sst_c && x.rating_condition.ambient_c < ambient_c).sort((a, b) => b.rating_condition.ambient_c - a.rating_condition.ambient_c)[0];
      if (cooler && r.capacity_kw > cooler.capacity_kw * 1.05)
        r.flags.push(`${pct(r.capacity_kw)} at ${ambient_c} °C ambient is more than the ${pct(cooler.capacity_kw)} printed at ${cooler.rating_condition.ambient_c} °C`);
      const line = recs.filter((x) => x.rating_condition.ambient_c === ambient_c).sort((a, b) => b.rating_condition.sst_c - a.rating_condition.sst_c);
      const i = line.indexOf(r), warmer = line[i - 1], colder = line[i + 1];
      for (const [hi, lo] of [[warmer, r], [r, colder]])
        if (hi && lo && lo.capacity_kw >= hi.capacity_kw)
          r.flags.push(`capacity does not fall from ${pct(hi.capacity_kw)} at ${hi.rating_condition.sst_c} °C SST to ${pct(lo.capacity_kw)} at ${lo.rating_condition.sst_c} °C`);
      if (warmer && colder && r.power_kw > 1.25 * Math.max(warmer.power_kw, colder.power_kw))
        r.flags.push(`power input of ${pct(r.power_kw)} is far above the neighbouring SST columns (${pct(warmer.power_kw)} and ${pct(colder.power_kw)})`);
    }
  }
}

// ---------------------------------------------------------------- one row per model
function loadSingle(id, cfg, t) {
  const { col, header, data } = t;
  const skip = new Set([col.model, ...(col.page === undefined ? [] : [col.page]), ...(cfg.ignore_columns || []).map((n) => header.indexOf(n))]);
  const units = [], records = [];
  for (const row of data) {
    const model = clean(String(row[col.model]));
    const unit = makeUnit(id, row, t, skip, units.filter((u) => u.model === model).length + 1);
    const get = (k, f = toNum) => (col[k] === undefined ? null : f(row[col[k]]));
    const rec = {
      catalogue: id, unit_id: unit.id, model, rating_condition: null,
      capacity_kw: get("capacity_kw"), air_flow_m3h: get("air_flow_m3h"), surface_area_m2: get("surface_area_m2"),
      power_kw: col.power_w === undefined ? get("power_kw") : (get("power_w") === null ? null : get("power_w") / 1000),
      sdt_c: null, specs: unit.specs, source_page: unit.source_page, status: "ok", flags: [],
    };
    const fans = cfg.fan_power_per_motor && model.match(/[A-Z]\.(\d+)/);
    if (fans && rec.power_kw !== null) rec.power_kw = Math.round(rec.power_kw * Number(fans[1]) * 1000) / 1000; // total, for comparing models
    unit.air_throw_m = get("air_throw_m", leadNum);
    if (col.defrost !== undefined) unit.electric_defrost = /-\s*E$/i.test(model);

    // the same model listed again with the same data (page number aside) is one model;
    // a value missing from one listing is taken from the other
    const twin = units.find((u) => u.model === model && Object.keys(unit.specs).every((k) => u.specs[k] === unit.specs[k] || u.specs[k] === null || unit.specs[k] === null));
    if (twin) {
      for (const k of Object.keys(unit.specs)) twin.specs[k] ??= unit.specs[k];
      for (const k of ["weight_kg", "length_mm", "width_mm", "height_mm"]) twin[k] ??= unit[k];
      continue;
    }
    units.push(unit); records.push(rec);
  }
  return { units, records, ambients: [], ssts: [] };
}

// one loader per catalogue; they share the two sheet layouts
const LOADERS = {
  air_cooled: loadRated,
  water_cooled: loadRated,
  ammonia_evaporator: loadSingle,
  blast_freezer: loadSingle,
  evaporative_condenser: loadSingle,
  freon_evaporator: loadSingle,
};

function applyKnownMisprints(cfg, units, records) {
  const stillPrinted = (u, r, printed) => Object.entries(printed).every(([k, v]) => (r[k] ?? u[k]) === v);
  for (const u of units) {
    const recs = records.filter((r) => r.unit_id === u.id);
    for (const x of cfg.exclude.filter((e) => e.model === u.model)) {
      const point = x.sst_c !== undefined;
      const bad = recs.filter((r) => (!point || (r.rating_condition.ambient_c === x.ambient_c && r.rating_condition.sst_c === x.sst_c)) && stillPrinted(u, r, x.printed));
      if (!bad.length) continue;
      if (!point) u.excluded = x.reason;
      for (const r of point ? bad : recs) { r.status = "excluded"; r.flags = [x.reason]; }
    }
    for (const n of cfg.notes.filter((e) => e.model === u.model)) if (recs.some((r) => stillPrinted(u, r, n.printed))) u.notes.push(n.message);
  }
}

function markVariants(cfg, units) {
  const byModel = new Map();
  for (const u of units) byModel.set(u.model, [...(byModel.get(u.model) || []), u]);
  for (const [model, list] of byModel) {
    if (list.length < 2) continue;
    for (const u of list) {
      u.variant = `${cfg.page_label} ${u.source_page}, ${u.weight_kg ?? "?"} kg, ${u.length_mm ?? "?"} mm long`;
      u.notes.push(`Model number ${model} is printed for ${list.length} different units. This is the one on ${u.variant}; quote the weight and size when ordering.`);
    }
  }
}

const cache = new Map();

async function build(id, cfg, file) {
  const t = await readTable(id, cfg, file);
  const out = LOADERS[id](id, cfg, t);
  applyKnownMisprints(cfg, out.units, out.records);
  flagSuspects(out.units, cfg.layout === "rated" ? out.records : []);
  if (SUSPECT_POINTS === "exclude") for (const r of out.records) if (r.flags.length) r.status = "excluded";
  markVariants(cfg, out.units);
  const ref = t.title.match(/\bR-?\d{2,4}[a-z]?\b/i);
  return { id, config: cfg, label: cfg.label, title: t.title, file: cfg.file, refrigerant: ref ? ref[0] : null, ...out };
}

/** Loads one catalogue; the parsed copy is reused until the file changes. */
async function loadCatalogue(id, { dir = CATALOGUE_DIR } = {}) {
  const cfg = CATALOGUES[id];
  if (!cfg) throw new CatalogueError(`Unknown catalogue "${id}". Available: ${Object.keys(CATALOGUES).join(", ")}.`);
  const file = path.resolve(dir, cfg.file);
  let stat;
  try { stat = fs.statSync(file); } catch { throw new CatalogueError(`The ${cfg.label} catalogue file was not found: ${cfg.file}`); }
  const stamp = `${stat.mtimeMs}|${stat.size}`;
  const hit = cache.get(file);
  if (hit && hit.stamp === stamp) return hit.promise;
  const promise = build(id, cfg, file);
  cache.set(file, { stamp, promise });
  promise.catch(() => { if (cache.get(file)?.promise === promise) cache.delete(file); });
  return promise;
}

const loadAll = (opts) => Promise.all(Object.keys(CATALOGUES).map((id) => loadCatalogue(id, opts)));

module.exports = { loadCatalogue, loadAll, CatalogueError, toNum, leadNum };
