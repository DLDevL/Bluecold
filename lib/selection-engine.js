/*
 * BLUECOLD model selection engine (deterministic, no AI).
 *
 * The Excel catalogues in data/catalogue/ are the only source of truth (see
 * catalogue-config.js and catalogue-loader.js). For every catalogue:
 *   1. validate the input; missing inputs are reported, never assumed,
 *   2. look up each model's rated value at the operating conditions
 *      (capacity, power and SDT always come from the same rating point),
 *   3. keep the models whose rated value is at least the requirement and that
 *      pass the optional filters,
 *   4. recommend the smallest of them. Ties: lower power input, then lower
 *      weight. The next two are returned as alternatives.
 *
 * Operating conditions (condensing units):
 *   - ambient between rating points: the next HIGHER rated ambient is used,
 *     with a warning. Above the highest one nothing is selected.
 *   - SST between two columns: linear interpolation, flagged, and only for
 *     models rated in both neighbouring columns. Never extrapolated.
 */
const { loadCatalogue, loadAll, toNum } = require("./catalogue-loader");
const { CATALOGUES } = require("./catalogue-config");

const METRICS = {
  capacity_kw: { label: "Cooling capacity", unit: "kW" },
  air_flow_m3h: { label: "Air flow", unit: "m3/hr" },
  surface_area_m2: { label: "Surface area", unit: "m2" },
};
const INPUTS = {
  capacity_kw: { label: "Required cooling capacity (kW)", min: 0.01, max: 100000 },
  sst_c: { label: "Evaporating temperature SST (°C)", min: -100, max: 50 },
  ambient_c: { label: "Ambient temperature (°C)", min: -30, max: 70 },
  air_flow_m3h: { label: "Required air flow (m3/hr)", min: 1, max: 1e7 },
  surface_area_m2: { label: "Required surface area (m2)", min: 0.1, max: 1e6 },
  min_air_throw_m: { label: "Minimum air throw (m)", min: 0.1, max: 1000 },
  max_power_kw: { label: "Maximum power input (kW)", min: 0.01, max: 100000 },
  max_sdt_c: { label: "Maximum condensing temperature SDT (°C)", min: 0, max: 100 },
  max_length_mm: { label: "Maximum length (mm)", min: 1, max: 1e6 },
  max_width_mm: { label: "Maximum width (mm)", min: 1, max: 1e6 },
  max_height_mm: { label: "Maximum height (mm)", min: 1, max: 1e6 },
};
// `point` is the rating at the operating conditions, so these limits apply there
const FILTERS = [
  { key: "max_power_kw", get: (u, point) => point.power_kw, name: "power input", unit: "kW" }, // fan units: total of all fans
  { key: "max_sdt_c", get: (u, point) => point.sdt_c, name: "condensing SDT", unit: "°C" },
  { key: "min_air_throw_m", get: (u) => u.air_throw_m, min: true, name: "air throw", unit: "m" },
  { key: "max_length_mm", get: (u) => u.length_mm, name: "length", unit: "mm" },
  { key: "max_width_mm", get: (u) => u.width_mm, name: "width", unit: "mm" },
  { key: "max_height_mm", get: (u) => u.height_mm, name: "height", unit: "mm" },
];
const ALTERNATIVES = 2;

// compare at 0.000001 resolution: finer than any catalogue value, coarser than float noise
const exact = (x) => Math.round(x * 1e6);
const round = (x, dp) => Math.round(x * 10 ** dp) / 10 ** dp;
const given = (v) => v !== null && v !== undefined && v !== "";

// ---------------------------------------------------------------- input
function validate(cat, raw) {
  const cfg = cat.config;
  const errors = [], missing = [], warnings = [], input = {};
  const used = new Set([...cfg.required, ...cfg.metrics, ...cfg.filters]);

  for (const [k, def] of Object.entries(INPUTS)) {
    if (!given(raw[k])) continue;
    if (!used.has(k)) {
      if (k === "ambient_c" && cfg.layout === "rated") {
        if (toNum(raw[k]) > Math.max(...cat.ambients)) warnings.push({ code: "ambient_above_catalogue", message: `${raw[k]} °C ambient is above the ${cat.ambients.join(", ")} °C at which this catalogue is rated; confirm the selection with the technical team.` });
      } else if (!(k === "capacity_kw" || k === "sst_c" || k === "ambient_c")) warnings.push({ code: "input_not_used", message: `${def.label} is not used for the ${cfg.label} catalogue.` });
      continue;
    }
    const v = toNum(raw[k]);
    if (v === null) errors.push({ field: k, message: `${def.label} is not a number.` });
    else if (v < def.min || v > def.max) errors.push({ field: k, message: `${def.label} must be between ${def.min} and ${def.max}.` });
    else input[k] = v;
  }

  for (const k of cfg.required) {
    if (k === "air_flow_or_surface_area") {
      if (!given(raw.air_flow_m3h) && !given(raw.surface_area_m2)) missing.push({ field: k, message: cfg.no_capacity });
    } else if (!given(raw[k])) missing.push({ field: k, message: `${INPUTS[k].label} is missing.` });
  }

  if (given(raw.family) && cfg.filters.includes("family")) {
    const f = cfg.families.find((x) => x === String(raw.family).trim().toUpperCase());
    if (f) input.family = f;
    else errors.push({ field: "family", message: `Model family must be one of ${cfg.families.join(", ")}.` });
  }
  if (cfg.filters.includes("electric_defrost") && given(raw.electric_defrost)) input.electric_defrost = raw.electric_defrost === true || raw.electric_defrost === "true";

  if (given(raw.refrigerant)) {
    const norm = (r) => String(r).toUpperCase().replace(/[^A-Z0-9]/g, "");
    if (cat.refrigerant && norm(raw.refrigerant) !== norm(cat.refrigerant))
      errors.push({ field: "refrigerant", message: `Refrigerant "${raw.refrigerant}" is not in the available catalogue data (available: ${cat.refrigerant}).` });
    else if (!cat.refrigerant) warnings.push({ code: "refrigerant_not_stated", message: `The ${cfg.label} catalogue does not state a refrigerant, so ${raw.refrigerant} could not be checked.` });
  }
  if (cat.refrigerant) input.refrigerant = cat.refrigerant;
  if (input.sst_c !== undefined && input.ambient_c !== undefined && input.sst_c >= input.ambient_c)
    errors.push({ field: "sst_c", message: "SST must be lower than the ambient temperature." });
  return { errors, missing, warnings, input };
}

// ---------------------------------------------------------------- operating conditions
function resolveConditions(cat, input) {
  if (cat.config.layout !== "rated") return { reasons: [], warnings: [], cond: null };
  const reasons = [], warnings = [];
  let ambient = cat.ambients[cat.ambients.length - 1];
  if (cat.config.required.includes("ambient_c")) {
    const list = cat.ambients.join(", ");
    ambient = cat.ambients.find((a) => a >= input.ambient_c);
    if (ambient === undefined) reasons.push({ code: "ambient_above_catalogue", message: `${input.ambient_c} °C ambient is outside the catalogue data, which ends at ${cat.ambients[cat.ambients.length - 1]} °C.`, suggestion: "Capacity falls as ambient rises, so no catalogue rating is safe to use here; refer to the technical team." });
    else if (ambient !== input.ambient_c) warnings.push({ code: "ambient_rounded_up", message: `${input.ambient_c} °C ambient is not a rating point (${list} °C), so the next higher one, ${ambient} °C, was used.` });
  } else warnings.push({ code: "fixed_ambient", message: `All ratings in this catalogue are at ${cat.ambients.join(", ")} °C ambient.` });

  const s = input.sst_c;
  const above = cat.ssts.filter((x) => x >= s).pop(), below = cat.ssts.find((x) => x <= s); // ssts run warm to cold
  if (above === undefined || below === undefined)
    reasons.push({ code: "sst_outside_catalogue", message: `${s} °C SST is outside the catalogue range (${cat.ssts[0]} to ${cat.ssts[cat.ssts.length - 1]} °C).` });
  if (reasons.length) return { reasons, warnings, cond: null };
  const interpolated = above !== below;
  if (interpolated) warnings.push({ code: "interpolated", message: `${s} °C SST is not a catalogue column. Values are interpolated between the ${above} °C and ${below} °C columns; they are not printed catalogue ratings.` });
  return { reasons, warnings, cond: { ambient_c: ambient, sst_c: s, interpolated, between: interpolated ? [above, below] : null } };
}

function recordsByUnit(cat) {
  if (!cat.byUnit) {
    const m = new Map();
    for (const r of cat.records) { if (!m.has(r.unit_id)) m.set(r.unit_id, []); m.get(r.unit_id).push(r); }
    Object.defineProperty(cat, "byUnit", { value: m, configurable: true });
  }
  return cat.byUnit;
}

/** One model's rating at the operating conditions: { point } or { code, reason }. */
function ratingOf(cat, unit, cond) {
  const recs = recordsByUnit(cat).get(unit.id) || [];
  if (unit.excluded) return { code: "catalogue_error", reason: unit.excluded };
  if (!cond) {
    const r = recs[0];
    return { point: { ...pick(r), status: "catalogue", flags: r.flags } };
  }
  const at = (s) => recs.find((r) => r.rating_condition.ambient_c === cond.ambient_c && r.rating_condition.sst_c === s);
  const ends = (cond.between || [cond.sst_c]).map(at);
  if (ends.some((r) => !r)) return { code: "condition_not_rated", reason: cond.interpolated ? `Not rated at both ${cond.between[0]} °C and ${cond.between[1]} °C SST at ${cond.ambient_c} °C ambient, so it cannot be interpolated.` : `Not rated at ${cond.sst_c} °C SST / ${cond.ambient_c} °C ambient.` };
  const bad = ends.find((r) => r.status === "excluded");
  if (bad) return { code: "catalogue_error", reason: bad.flags[0] };
  const base = { ambient_c: cond.ambient_c, sst_c: cond.sst_c, flags: [...new Set(ends.flatMap((r) => r.flags))] };
  if (!cond.interpolated) return { point: { ...pick(ends[0]), ...base, status: "catalogue" } };
  const [a, b] = ends, t = (cond.sst_c - cond.between[0]) / (cond.between[1] - cond.between[0]);
  const lerp = (f, dp) => (a[f] === null || b[f] === null ? null : round(a[f] + t * (b[f] - a[f]), dp));
  return { point: { ...pick(a), capacity_kw: lerp("capacity_kw", 3), power_kw: lerp("power_kw", 3), sdt_c: lerp("sdt_c", 1), ...base, status: "interpolated", between: ends.map((r) => ({ sst_c: r.rating_condition.sst_c, ...pick(r) })) } };
}
const pick = (r) => ({ capacity_kw: r.capacity_kw, air_flow_m3h: r.air_flow_m3h, surface_area_m2: r.surface_area_m2, power_kw: r.power_kw, sdt_c: r.sdt_c });

function filterReason(unit, point, input, cfg) {
  if (input.family && !unit.model.toUpperCase().startsWith(input.family)) return `Not a ${input.family} model.`;
  if (input.electric_defrost !== undefined && unit.electric_defrost !== input.electric_defrost) return input.electric_defrost ? "No electric defrost." : "Has electric defrost.";
  if (input.air_flow_m3h !== undefined && !cfg.metrics.includes("air_flow_m3h")) {
    if (point.air_flow_m3h === null) return "Air flow is not given in the catalogue.";
    if (point.air_flow_m3h < input.air_flow_m3h) return `Air flow ${point.air_flow_m3h} m3/hr is below ${input.air_flow_m3h} m3/hr.`;
  }
  for (const f of FILTERS) {
    const want = input[f.key];
    if (want === undefined) continue;
    const v = f.get(unit, point);
    const name = f.key === "max_power_kw" && cfg.fan_power_per_motor ? "total fan power" : f.name;
    if (!given(v)) return `The ${name} is not given in the catalogue, so your limit cannot be checked.`;
    if (f.min ? v < want : v > want) return `The ${name} of ${v} ${f.unit} is ${f.min ? "below the minimum" : "above the maximum"} of ${want} ${f.unit}.`;
  }
  return null;
}

// ---------------------------------------------------------------- output
function unitSummary(cat, u) {
  return { id: u.id, catalogue: cat.id, catalogue_label: cat.label, model: u.model, variant: u.variant, refrigerant: cat.refrigerant, source: { file: cat.file, page: u.source_page, page_label: cat.config.page_label }, specifications: u.specs, notes: u.notes };
}

function candidate(cat, u, point, required) {
  const ratings = Object.entries(required).map(([key, need]) => ({
    key, ...METRICS[key], value: point[key], required: need,
    margin: round(point[key] - need, 3), margin_pct: round(((point[key] - need) / need) * 100, 1),
  }));
  const { flags, ...performance } = point;
  if (cat.config.layout === "rated") performance.cop = point.power_kw ? round(point.capacity_kw / point.power_kw, 2) : null;
  else delete performance.sdt_c;
  if (cat.config.fan_power_per_motor) { // printed per fan; this is the calculated total
    performance.total_fan_power_kw = point.power_kw; delete performance.power_kw; }
  const warnings = [
    ...flags.map((f) => ({ code: "suspect_rating", message: `${u.model}: possible catalogue misprint - ${f}. Confirm this rating before ordering.` })),
    ...u.notes.map((n) => ({ code: "catalogue_note", message: `${u.model}: ${n}` })),
  ];
  return { ...unitSummary(cat, u), performance, ratings, warnings, weight_kg: u.weight_kg, power_for_ranking: point.power_kw };
}

// least oversizing first (sum of margins when two values are required);
// ties: lower power input, lower weight, then model number. A value the
// catalogue does not give ranks after one it does.
function compareCandidates(a, b) {
  const over = (c) => (c.ratings.length === 1 ? exact(c.ratings[0].value) : exact(c.ratings.reduce((s, r) => s + r.value / r.required, 0)));
  const last = (x) => x ?? Infinity;
  return over(a) - over(b) ||
    cmp(last(a.power_for_ranking), last(b.power_for_ranking)) ||
    cmp(last(a.weight_kg), last(b.weight_kg)) ||
    a.model.localeCompare(b.model) || a.id.localeCompare(b.id);
}
const cmp = (x, y) => (x === y ? 0 : x < y ? -1 : 1);

function describe(point, required) {
  return Object.keys(required).map((k) => `${point[k] ?? "not given"} ${METRICS[k].unit}`).join(", ");
}

/** Selection on an already loaded catalogue (synchronous). */
function selectFrom(cat, raw = {}) {
  const { errors, missing, warnings, input } = validate(cat, raw);
  const cfg = cat.config;
  const result = {
    catalogue: { id: cat.id, label: cat.label, title: cat.title, file: cat.file },
    input, status: null, conditions: null,
    recommended: null, alternatives: [], qualifying: [], rejected: [],
    largest_available: null, no_match_reasons: [], warnings,
    available_conditions: { ambient_temperatures_c: cat.ambients, sst_values_c: cat.ssts },
  };
  if (errors.length || missing.length) return { ...result, status: errors.length ? "invalid_input" : "needs_input", errors: [...errors, ...missing], missing: missing.map((m) => m.field) };
  if (cfg.always_warn) warnings.push({ code: "catalogue_basis", message: cfg.always_warn });

  const required = Object.fromEntries(cfg.metrics.filter((m) => input[m] !== undefined).map((m) => [m, input[m]]));
  const { reasons, warnings: w2, cond } = resolveConditions(cat, input);
  warnings.push(...w2);
  if (reasons.length) return { ...result, status: "no_match", no_match_reasons: reasons };
  result.conditions = cond;

  const eligible = [], qualifying = [], rejected = result.rejected;
  for (const u of cat.units) {
    const reject = (reason_code, reason, extra) => rejected.push({ id: u.id, model: u.model, variant: u.variant, reason_code, reason, ...extra });
    const { point, code, reason } = ratingOf(cat, u, cond);
    if (!point) { reject(code, reason); continue; }
    const filtered = filterReason(u, point, input, cfg);
    if (filtered) { reject("filtered_out", filtered, { value: point[cfg.metrics[0]] }); continue; }
    const c = candidate(cat, u, point, required);
    eligible.push(c);
    const short = c.ratings.filter((r) => r.value === null || exact(r.value) < exact(r.required));
    if (short.length) reject("insufficient_capacity", short.map((r) => `${r.label} ${r.value ?? "not given"} ${r.unit} is below the required ${r.required} ${r.unit}.`).join(" "), { value: c.ratings[0].value });
    else qualifying.push(c);
  }
  qualifying.sort(compareCandidates);
  const order = { insufficient_capacity: 0, filtered_out: 1, catalogue_error: 2, condition_not_rated: 3 };
  rejected.sort((a, b) => order[a.reason_code] - order[b.reason_code] || (b.value ?? 0) - (a.value ?? 0) || a.model.localeCompare(b.model));
  result.qualifying = qualifying;

  const metric = cfg.metrics.find((m) => required[m] !== undefined);
  const where = cond ? ` at ${cond.sst_c} °C SST and ${cond.ambient_c} °C ambient` : "";
  if (qualifying.length) {
    const [best, ...rest] = qualifying;
    const unrated = cond?.interpolated ? rejected.filter((r) => r.reason_code === "condition_not_rated").length : 0;
    if (unrated) warnings.push({ code: "skipped_not_interpolable", message: `${unrated} model(s) were skipped because they are not rated in both neighbouring SST columns; a smaller one may suit. Check the nearest catalogue SST as well.` });
    return { ...result, status: "recommended", recommended: best, alternatives: rest.slice(0, ALTERNATIVES), warnings: [...warnings, ...best.warnings] };
  }

  const no = result.no_match_reasons;
  if (!eligible.length) result.warnings = warnings.filter((w) => w.code !== "interpolated"); // nothing was interpolated
  if (eligible.length) {
    const largest = [...eligible].sort((a, b) => (b.performance[metric] ?? 0) - (a.performance[metric] ?? 0) || compareCandidates(a, b))[0];
    result.largest_available = largest;
    const filteredBig = rejected.filter((r) => r.reason_code === "filtered_out").length;
    no.push({ code: "insufficient_capacity", message: `No model${filteredBig ? " within your limits" : ""} reaches ${describe(required, required)}${where}. The largest available is ${largest.model} with ${describe(largest.performance, required)}.` });
    result.warnings = [...warnings, ...largest.warnings];
  } else if (rejected.some((r) => r.reason_code === "filtered_out")) {
    no.push({ code: "filtered_out", message: "No model meets the limits you gave (power input, condensing SDT, size, air throw, air flow, family or defrost)." });
  } else {
    const held = rejected.some((r) => r.reason_code === "catalogue_error");
    const rated = cat.ssts.filter((s) => s < input.sst_c && cat.records.some((r) => r.status !== "excluded" && r.rating_condition.sst_c === s && r.rating_condition.ambient_c === cond.ambient_c));
    no.push({
      code: "no_data_at_condition", message: `No model has usable catalogue ratings${where}${held ? " (known catalogue errors are excluded)" : ""}.`,
      ...(rated.length ? { nearest_sst_c: rated[0], suggestion: `For a conservative selection, check at the next lower rated SST (${rated[0]} °C).` } : {}),
    });
  }
  const hint = eligible.length || rejected.some((r) => r.reason_code === "filtered_out") ? limitHint(cat, raw, input) : null;
  if (hint) no.push(hint);
  return { ...result, status: "no_match" };
}

/** When a power or SDT limit leaves nothing: the lowest values that would give a model. */
function limitHint(cat, raw, input) {
  const keys = ["max_power_kw", "max_sdt_c"].filter((k) => input[k] !== undefined);
  if (!keys.length) return null;
  const fits = selectFrom(cat, { ...raw, max_power_kw: null, max_sdt_c: null }).qualifying;
  const parts = keys.map((k) => {
    const value = (c) => (k === "max_sdt_c" ? c.performance.sdt_c : c.power_for_ranking);
    const best = fits.filter((c) => given(value(c))).sort((a, b) => value(a) - value(b))[0];
    const name = k === "max_sdt_c" ? "condensing SDT" : cat.config.fan_power_per_motor ? "total fan power" : "power input";
    return best && `the lowest ${name} is ${value(best)} ${k === "max_sdt_c" ? "°C" : "kW"} (${best.model})`;
  }).filter(Boolean);
  return parts.length ? { code: "limit_too_low", message: `Among models that otherwise meet the requirement, ${parts.join(" and ")}.` } : null;
}

/**
 * Entry point: select("air_cooled", { capacity_kw: 6, sst_c: 2, ambient_c: 30 })
 * Catalogue ids are the keys of CATALOGUES in catalogue-config.js.
 */
async function select(catalogue, params = {}, options = {}) {
  return selectFrom(await loadCatalogue(catalogue, options), params);
}

/** Result for the browser: hundreds of rejected models are cut to the closest ones. */
function compactResult(result, keepIds = []) {
  const keep = new Set(keepIds), count = {};
  const rejected = result.rejected.filter((r) => {
    count[r.reason_code] = (count[r.reason_code] || 0) + 1;
    return count[r.reason_code] <= 10 || keep.has(r.id);
  });
  return { ...result, qualifying: result.qualifying.filter((c) => keep.has(c.id)), qualifying_count: result.qualifying.length, rejected, rejected_counts: count };
}

/** Models whose printed number appears in free text ("specs of 871H.2?"), in any catalogue. */
async function findUnits(text, params = {}, options = {}) {
  const t = String(text || "").toUpperCase();
  const hits = [];
  for (const cat of await loadAll(options)) {
    for (const u of cat.units) {
      // spaces are tolerated; whole token only
      u.pattern ??= new RegExp(`(?<![A-Z0-9/.])${u.model.toUpperCase().replace(/\s+/g, "").split("").map((c) => c.replace(/[.*+?^${}()|[\]\\/-]/g, "\\$&")).join("\\s*")}(?![A-Z0-9/]|\\.\\d)`);
      const m = t.match(u.pattern);
      if (m) hits.push({ cat, u, from: m.index, to: m.index + m[0].length });
    }
  }
  // "BLC 430-M.1 -E" also contains "BLC 430-M.1": keep the longest match
  const best = hits.filter((h) => !hits.some((o) => o.from <= h.from && o.to >= h.to && o.to - o.from > h.to - h.from));
  return best.map(({ cat, u }) => {
    const rated = cat.records.filter((r) => r.unit_id === u.id && r.status !== "excluded");
    const range = (f) => { const v = rated.map(f).filter((x) => x !== null); return v.length ? [Math.min(...v), Math.max(...v)] : null; };
    const out = { ...unitSummary(cat, u), excluded: u.excluded, capacity_range_kw: range((r) => r.capacity_kw), at_condition: null };
    if (cat.config.layout !== "rated") return out;
    out.rated_ambients_c = [...new Set(rated.map((r) => r.rating_condition.ambient_c))].sort((a, b) => a - b);
    out.rated_sst_range_c = range((r) => r.rating_condition.sst_c);
    if (given(params.sst_c) && (given(params.ambient_c) || !cat.config.required.includes("ambient_c"))) {
      const { cond } = resolveConditions(cat, params);
      const r = cond ? ratingOf(cat, u, cond) : { reason: "Outside the catalogue conditions." };
      out.at_condition = r.point ? { ...r.point } : { ambient_c: params.ambient_c ?? cat.ambients[0], sst_c: params.sst_c, status: "not_rated", reason: r.reason };
    }
    return out;
  });
}

module.exports = { select, selectFrom, compactResult, findUnits, compareCandidates, CATALOGUES, METRICS };
