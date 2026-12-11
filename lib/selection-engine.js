/*
 * BLUECOLD condensing-unit selection engine (deterministic, no AI).
 *
 * The catalogue dataset (data/catalogue/r404a-single-stage.json) is the only
 * source of truth. For a requirement (capacity, SST, ambient, refrigerant) the
 * engine:
 *   1. validates the input,
 *   2. checks that the exact SST and ambient are catalogue rating points,
 *   3. takes, for every unit, the ONE performance record at exactly that
 *      refrigerant + ambient + SST (capacity, power and SDT always come from the
 *      same record),
 *   4. rejects units without a verified record and units whose verified
 *      capacity is below the requirement,
 *   5. sorts the qualifying units by capacity (then power, then weight, then
 *      footprint) and recommends the smallest.
 *
 * It never extrapolates, never substitutes the nearest condition and never
 * uses a record that is flagged for manual review. An optional, clearly
 * labelled SST interpolation estimate can be requested, but it is never
 * returned as the recommendation.
 */
const DEFAULT_DATASET = require("../data/catalogue/r404a-single-stage.json");

const EPS = 1e-9;
const same = (a, b) => Math.abs(a - b) < EPS;
// compare kW values at 0.001 kW resolution (catalogue prints 2 decimals) to avoid float noise
const kw = (x) => Math.round(x * 1000);

const LIMITS = {
  capacity_kw: { min: 0.01, max: 10000 },
  sst_c: { min: -100, max: 50 },
  ambient_c: { min: -30, max: 70 },
};

function toNumber(v) {
  if (typeof v === "number") return v;
  if (typeof v === "string" && v.trim() !== "" && /^[-+]?\d*\.?\d+$/.test(v.trim())) return Number(v.trim());
  return NaN;
}

function validate(input, dataset) {
  const errors = [];
  const capacity_kw = toNumber(input.capacity_kw);
  const sst_c = toNumber(input.sst_c);
  const ambient_c = toNumber(input.ambient_c);
  const refrigerant = (input.refrigerant || dataset.refrigerants[0] || "").toString().trim();

  if (!Number.isFinite(capacity_kw)) errors.push({ field: "capacity_kw", message: "Required cooling capacity (kW) is missing or not a number." });
  else if (capacity_kw < LIMITS.capacity_kw.min || capacity_kw > LIMITS.capacity_kw.max)
    errors.push({ field: "capacity_kw", message: `Required cooling capacity must be between ${LIMITS.capacity_kw.min} and ${LIMITS.capacity_kw.max} kW.` });

  if (!Number.isFinite(sst_c)) errors.push({ field: "sst_c", message: "Evaporating temperature SST (°C) is missing or not a number." });
  else if (sst_c < LIMITS.sst_c.min || sst_c > LIMITS.sst_c.max)
    errors.push({ field: "sst_c", message: `SST must be between ${LIMITS.sst_c.min} and ${LIMITS.sst_c.max} °C.` });

  if (!Number.isFinite(ambient_c)) errors.push({ field: "ambient_c", message: "Ambient temperature (°C) is missing or not a number." });
  else if (ambient_c < LIMITS.ambient_c.min || ambient_c > LIMITS.ambient_c.max)
    errors.push({ field: "ambient_c", message: `Ambient temperature must be between ${LIMITS.ambient_c.min} and ${LIMITS.ambient_c.max} °C.` });

  const knownRefrigerant = dataset.refrigerants.find((r) => r.toLowerCase() === refrigerant.toLowerCase());
  if (!knownRefrigerant)
    errors.push({ field: "refrigerant", message: `Refrigerant "${refrigerant}" is not in the available catalogue data (available: ${dataset.refrigerants.join(", ")}).` });

  if (Number.isFinite(sst_c) && Number.isFinite(ambient_c) && sst_c >= ambient_c)
    errors.push({ field: "sst_c", message: "SST must be lower than the ambient temperature for an air-cooled condensing unit." });

  return { errors, input: { capacity_kw, sst_c, ambient_c, refrigerant: knownRefrigerant || refrigerant } };
}

function nearest(values, x) {
  const sorted = [...values].sort((a, b) => a - b);
  const below = sorted.filter((v) => v < x).pop();
  const above = sorted.find((v) => v > x);
  return { below: below ?? null, above: above ?? null };
}

function unitSummary(m) {
  return {
    id: m.id,
    model: m.model,
    model_as_printed: m.model_as_printed,
    refrigerant: m.refrigerant,
    compressor_type: m.compressor_type,
    catalogue_section: m.catalogue_section,
    catalogue_note: m.catalogue_note,
    source: m.source,
    specifications: m.specifications,
  };
}

function candidate(m, rec, required) {
  const margin = Math.round((rec.cooling_capacity_kw - required) * 1000) / 1000;
  return {
    ...unitSummary(m),
    performance: {
      ambient_temperature_c: rec.ambient_temperature_c,
      sst_c: rec.sst_c,
      cooling_capacity_kw: rec.cooling_capacity_kw,
      power_input_kw: rec.power_input_kw,
      condensing_sdt_c: rec.condensing_sdt_c,
      status: rec.status,
    },
    required_capacity_kw: required,
    capacity_margin_kw: margin,
    capacity_margin_pct: Math.round((margin / required) * 1000) / 10,
    suitable: kw(rec.cooling_capacity_kw) >= kw(required),
  };
}

// smallest capacity first; ties -> lower power input, lower weight, smaller footprint, model number
function compareCandidates(a, b) {
  const d1 = kw(a.performance.cooling_capacity_kw) - kw(b.performance.cooling_capacity_kw);
  if (d1) return d1;
  const d2 = kw(a.performance.power_input_kw) - kw(b.performance.power_input_kw);
  if (d2) return d2;
  const wa = a.specifications.weight_kg ?? Infinity, wb = b.specifications.weight_kg ?? Infinity;
  if (wa !== wb) return wa - wb;
  const fa = (a.specifications.length_mm ?? Infinity) * (a.specifications.width_mm ?? Infinity);
  const fb = (b.specifications.length_mm ?? Infinity) * (b.specifications.width_mm ?? Infinity);
  if (fa !== fb) return fa - fb;
  return a.model.localeCompare(b.model);
}

/**
 * Optional engineering estimate: linear interpolation in SST between the two
 * bracketing catalogue SST columns at an exact catalogue ambient, using only
 * verified records of the same unit. Never extrapolates.
 */
function interpolateEstimates(models, input, sstBelow, sstAbove) {
  if (sstBelow === null || sstAbove === null) return [];
  const t = (input.sst_c - sstBelow) / (sstAbove - sstBelow);
  const out = [];
  for (const m of models) {
    const at = (s) => m.performance.find((r) => same(r.ambient_temperature_c, input.ambient_c) && same(r.sst_c, s) && r.status === "verified");
    const lo = at(sstBelow), hi = at(sstAbove);
    if (!lo || !hi) continue;
    const lerp = (f) => Math.round((lo[f] + t * (hi[f] - lo[f])) * 100) / 100;
    const est = {
      ambient_temperature_c: input.ambient_c,
      sst_c: input.sst_c,
      cooling_capacity_kw: lerp("cooling_capacity_kw"),
      power_input_kw: lerp("power_input_kw"),
      condensing_sdt_c: Math.round((lo.condensing_sdt_c + t * (hi.condensing_sdt_c - lo.condensing_sdt_c)) * 10) / 10,
      status: "estimate",
    };
    if (kw(est.cooling_capacity_kw) < kw(input.capacity_kw)) continue;
    out.push({
      ...unitSummary(m),
      performance: est,
      basis: { method: "linear interpolation in SST", between: [lo, hi].map((r) => ({ sst_c: r.sst_c, cooling_capacity_kw: r.cooling_capacity_kw, power_input_kw: r.power_input_kw, condensing_sdt_c: r.condensing_sdt_c })) },
      required_capacity_kw: input.capacity_kw,
      capacity_margin_kw: Math.round((est.cooling_capacity_kw - input.capacity_kw) * 1000) / 1000,
      label: "ESTIMATE — interpolated, not verified catalogue performance. Engineering review required.",
    });
  }
  return out.sort(compareCandidates);
}

function selectModel(rawInput, options = {}) {
  const dataset = options.dataset || DEFAULT_DATASET;
  const { errors, input } = validate(rawInput || {}, dataset);

  const base = {
    input,
    dataset: { title: dataset.title, source: dataset.source.document, pages: dataset.source.pages },
    data_basis: "verified_catalogue",
    exact_catalogue_match: false,
    recommended: null,
    alternatives: [],
    rejected: [],
    no_match_reasons: [],
    estimates: [],
    available_conditions: { ambient_temperatures_c: dataset.ambient_temperatures_c, sst_values_c: dataset.sst_values_c },
  };

  if (errors.length) return { ...base, status: "invalid_input", errors };

  const models = dataset.models.filter((m) => m.refrigerant.toLowerCase() === input.refrigerant.toLowerCase());
  const ambientListed = dataset.ambient_temperatures_c.some((a) => same(a, input.ambient_c));
  const sstListed = dataset.sst_values_c.some((s) => same(s, input.sst_c));
  const sstPrintedEmpty = !sstListed && (dataset.sst_columns_printed_c || []).some((s) => same(s, input.sst_c));

  const reasons = [];
  if (!ambientListed) {
    const n = nearest(dataset.ambient_temperatures_c, input.ambient_c);
    reasons.push({
      code: "ambient_not_in_catalogue",
      message: `${input.ambient_c} °C ambient is not a rating point in the catalogue. Performance is published only at ${dataset.ambient_temperatures_c.join(", ")} °C ambient.`,
      nearest: n,
      suggestion: n.above !== null ? `For a conservative selection, check at the next higher listed ambient (${n.above} °C).` : "The requested ambient is above the highest catalogue rating point; refer to the technical team.",
    });
  }
  if (!sstListed) {
    const n = nearest(dataset.sst_values_c, input.sst_c);
    reasons.push({
      code: sstPrintedEmpty ? "sst_column_empty" : "sst_not_in_catalogue",
      message: sstPrintedEmpty
        ? `The catalogue prints an SST column for ${input.sst_c} °C, but no unit has performance data in it.`
        : `${input.sst_c} °C SST is not a rating point in the catalogue.`,
      nearest: n,
      suggestion: n.below !== null ? `For a conservative selection, check at the next lower listed SST (${n.below} °C).` : "The requested SST is below the lowest catalogue rating point; refer to the technical team.",
    });
  }

  if (!ambientListed || !sstListed) {
    const estimates = options.include_estimates && ambientListed && !sstListed
      ? interpolateEstimates(models, input, nearest(dataset.sst_values_c, input.sst_c).below, nearest(dataset.sst_values_c, input.sst_c).above)
      : [];
    return { ...base, status: "no_match", no_match_reasons: reasons, estimates };
  }

  const qualifying = [];
  const rejected = [];
  let ratedHere = 0, reviewHere = 0;
  for (const m of models) {
    const rec = m.performance.find((r) => same(r.ambient_temperature_c, input.ambient_c) && same(r.sst_c, input.sst_c));
    if (!rec) {
      rejected.push({ ...unitSummary(m), reason_code: "condition_not_rated", reason: `No catalogue performance data at ${input.sst_c} °C SST / ${input.ambient_c} °C ambient.` });
      continue;
    }
    ratedHere++;
    if (rec.status !== "verified") {
      reviewHere++;
      const why = [...(m.unit_flags || []), ...(rec.flags || [])];
      rejected.push({
        ...unitSummary(m),
        reason_code: "needs_review",
        reason: `Catalogue data for this condition is held for manual verification${why.length ? ": " + why[0] : "."}`,
      });
      continue;
    }
    const c = candidate(m, rec, input.capacity_kw);
    if (!c.suitable) {
      rejected.push({
        ...unitSummary(m),
        reason_code: "insufficient_capacity",
        reason: `Verified capacity ${rec.cooling_capacity_kw} kW is below the required ${input.capacity_kw} kW.`,
        cooling_capacity_kw: rec.cooling_capacity_kw,
        power_input_kw: rec.power_input_kw,
        shortfall_kw: Math.round((input.capacity_kw - rec.cooling_capacity_kw) * 1000) / 1000,
      });
      continue;
    }
    qualifying.push(c);
  }

  qualifying.sort(compareCandidates);
  // order rejections: capacity shortfalls (largest capacity first), then review, then not rated
  const order = { insufficient_capacity: 0, needs_review: 1, condition_not_rated: 2 };
  rejected.sort((a, b) => order[a.reason_code] - order[b.reason_code] || (b.cooling_capacity_kw ?? 0) - (a.cooling_capacity_kw ?? 0) || a.model.localeCompare(b.model));

  if (!qualifying.length) {
    if (ratedHere === 0) reasons.push({ code: "no_data_at_condition", message: `No unit in the catalogue has performance data at ${input.sst_c} °C SST and ${input.ambient_c} °C ambient.` });
    else if (ratedHere === reviewHere) reasons.push({ code: "data_incomplete", message: "The only catalogue data at this condition is held for manual verification." });
    else {
      const best = rejected.filter((r) => r.reason_code === "insufficient_capacity")[0];
      reasons.push({
        code: "insufficient_capacity",
        message: `No unit has enough verified capacity. The largest verified capacity at this condition is ${best.cooling_capacity_kw} kW (${best.model}), below the required ${input.capacity_kw} kW.`,
        max_available_kw: best.cooling_capacity_kw,
      });
      if (reviewHere) reasons.push({ code: "data_incomplete", message: `${reviewHere} unit(s) with data at this condition are held for manual verification and were not considered.` });
    }
    return { ...base, status: "no_match", exact_catalogue_match: true, rejected, no_match_reasons: reasons };
  }

  return {
    ...base,
    status: "recommended",
    exact_catalogue_match: true,
    recommended: qualifying[0],
    alternatives: qualifying.slice(1),
    rejected,
  };
}

/**
 * Units whose printed model number appears in free text ("specs of R43/2GES-2Y?").
 * Optionally attaches the catalogue record at a given SST + ambient. Never estimates.
 */
function findUnits(text, { sst_c = null, ambient_c = null, dataset = DEFAULT_DATASET } = {}) {
  const t = String(text || "").toUpperCase();
  const hits = dataset.models.filter((m) => {
    // spaces inside the model number are tolerated ("R404/6HE -35Y"); whole token only
    const pattern = m.model.toUpperCase().replace(/\s+/g, "").split("").map((c) => c.replace(/[.*+?^${}()|[\]\\/-]/g, "\\$&")).join("\\s*");
    const ok = new RegExp(`(^|[^A-Z0-9])${pattern}(?![A-Z0-9.])`).test(t);
    return ok;
  });
  return hits.map((m) => {
    const rated = m.performance.filter((r) => r.status === "verified");
    let at_condition = null;
    if (Number.isFinite(sst_c) && Number.isFinite(ambient_c)) {
      const r = m.performance.find((x) => same(x.ambient_temperature_c, ambient_c) && same(x.sst_c, sst_c));
      at_condition = r ? { ...r } : { ambient_temperature_c: ambient_c, sst_c, status: "not_rated" };
    }
    return {
      ...unitSummary(m),
      status: m.status,
      unit_flags: m.unit_flags,
      duplicate_model_number: dataset.models.filter((x) => x.model === m.model).length > 1,
      rated_ambients_c: [...new Set(rated.map((r) => r.ambient_temperature_c))].sort((a, b) => a - b),
      rated_sst_range_c: rated.length ? [Math.min(...rated.map((r) => r.sst_c)), Math.max(...rated.map((r) => r.sst_c))] : null,
      capacity_range_kw: rated.length ? [Math.min(...rated.map((r) => r.cooling_capacity_kw)), Math.max(...rated.map((r) => r.cooling_capacity_kw))] : null,
      at_condition,
    };
  });
}

module.exports = { selectModel, findUnits, validate, compareCandidates, DEFAULT_DATASET };
