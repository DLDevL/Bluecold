/*
 * Run: npm test   (node --test)
 *
 * Expected values are taken from the dataset at run time (never hardcoded
 * model answers), except the "golden" catalogue values, which were read by
 * eye from the rendered PDF pages to confirm the extraction.
 */
const test = require("node:test");
const assert = require("node:assert/strict");
const { selectModel, DEFAULT_DATASET: D } = require("../lib/selection-engine");

const verifiedAt = (amb, sst) =>
  D.models.flatMap((m) => m.performance.filter((r) => r.ambient_temperature_c === amb && r.sst_c === sst && r.status === "verified").map((r) => ({ m, r })));

// Brute-force oracle: smallest verified capacity >= requirement, ties by power then weight
function oracle(cap, sst, amb) {
  const ok = verifiedAt(amb, sst).filter(({ r }) => r.cooling_capacity_kw >= cap - 1e-9);
  ok.sort((a, b) => a.r.cooling_capacity_kw - b.r.cooling_capacity_kw || a.r.power_input_kw - b.r.power_input_kw || a.m.specifications.weight_kg - b.m.specifications.weight_kg);
  return ok[0] || null;
}

function recordOf(id, amb, sst) {
  return D.models.find((m) => m.id === id).performance.find((r) => r.ambient_temperature_c === amb && r.sst_c === sst);
}

function assertConsistent(res) {
  const r = res.recommended;
  const rec = recordOf(r.id, res.input.ambient_c, res.input.sst_c);
  // capacity, power input and SDT must all come from the same model + SST + ambient record
  assert.equal(r.performance.cooling_capacity_kw, rec.cooling_capacity_kw);
  assert.equal(r.performance.power_input_kw, rec.power_input_kw);
  assert.equal(r.performance.condensing_sdt_c, rec.condensing_sdt_c);
  assert.equal(r.performance.sst_c, res.input.sst_c);
  assert.equal(r.performance.ambient_temperature_c, res.input.ambient_c);
  assert.equal(rec.status, "verified");
  assert.ok(r.performance.cooling_capacity_kw >= res.input.capacity_kw, "never undersized");
  for (const a of res.alternatives) {
    assert.ok(a.performance.cooling_capacity_kw >= res.input.capacity_kw);
    assert.ok(a.performance.cooling_capacity_kw >= r.performance.cooling_capacity_kw);
    assert.equal(a.performance.power_input_kw, recordOf(a.id, res.input.ambient_c, res.input.sst_c).power_input_kw);
  }
}

// ---------------------------------------------------------------- golden values
test("extracted values match the PDF (visually verified cells)", () => {
  const golden = [
    ["R43/2GES-2Y", 30, 2, 5.34, 2.35, 48.1],
    ["R44/2FES-3Y", 30, 2, 6.05, 2.99, 51.4],
    ["R85/4DES-5Y", 41, -10, 10.88, 7.13, 53.0],
    ["R104/4DES-7Y", 41, -25, 5.87, 5.21, 47.0],
    ["R134/4JE-15Y", 38, -3, 35.11, 18.01, 54.6],
    ["R404/6HE-35Y", 30, 2, 90.9, 27.4, 42.0],
    ["R104/S4T-5.2Y", 30, -30, 7.23, 5.23, 36.9],
    ["R44/2EES-2Y", 38, -3, 6.69, 3.32, 49.4],
  ];
  for (const [model, amb, sst, cap, pwr, sdt] of golden) {
    const m = D.models.find((x) => x.model === model);
    assert.ok(m, model);
    const r = m.performance.find((x) => x.ambient_temperature_c === amb && x.sst_c === sst);
    assert.deepEqual([r.cooling_capacity_kw, r.power_input_kw, r.condensing_sdt_c], [cap, pwr, sdt], `${model} ${amb}/${sst}`);
  }
  const s = D.models.find((x) => x.model === "R43/2GES-2Y").specifications;
  assert.deepEqual(s, { suction_connection: '16mm (5/8")', discharge_connection: '10mm (3/8")', weight_kg: 97, length_mm: 850, width_mm: 700, height_mm: 600 });
});

test("dataset integrity: every record belongs to a unit and nothing is invented", () => {
  assert.equal(D.models.length, 60);
  for (const m of D.models) {
    assert.ok(m.model && m.id && m.source.page >= 6 && m.source.page <= 13);
    for (const r of m.performance) {
      assert.ok(D.ambient_temperatures_c.includes(r.ambient_temperature_c));
      if (r.status === "verified") {
        for (const f of ["cooling_capacity_kw", "power_input_kw", "condensing_sdt_c"]) assert.equal(typeof r[f], "number");
      }
    }
  }
  // known catalogue errors are held back
  for (const id of ["R135/4JE-22Y#p9-1", "R270/S6F-30.2Y#p11-1", "R104/S4T-5.2Y#p11-2"])
    assert.equal(D.models.find((m) => m.id === id).status, "needs_review", id);
});

// ---------------------------------------------------------------- required scenarios
test("1. requirement slightly below a listed capacity (5.3 kW, 2 °C SST, 30 °C) -> R43/2GES-2Y", () => {
  const res = selectModel({ capacity_kw: 5.3, sst_c: 2, ambient_c: 30 });
  assert.equal(res.status, "recommended");
  assert.equal(res.recommended.model, "R43/2GES-2Y");
  assert.equal(res.recommended.performance.cooling_capacity_kw, 5.34);
  assert.equal(res.recommended.performance.power_input_kw, 2.35);
  assert.equal(res.recommended.performance.condensing_sdt_c, 48.1);
  assert.equal(res.recommended.capacity_margin_kw, 0.04);
  assert.equal(res.exact_catalogue_match, true);
  assertConsistent(res);
});

test("2. requirement exactly equal to a listed capacity is suitable (margin 0)", () => {
  const res = selectModel({ capacity_kw: 5.34, sst_c: 2, ambient_c: 30 });
  assert.equal(res.recommended.model, "R43/2GES-2Y");
  assert.equal(res.recommended.capacity_margin_kw, 0);
  assertConsistent(res);
});

test("3. requirement just above the first unit's capacity moves to the next unit", () => {
  const res = selectModel({ capacity_kw: 5.35, sst_c: 2, ambient_c: 30 });
  assert.notEqual(res.recommended.model, "R43/2GES-2Y");
  assert.equal(res.recommended.id, oracle(5.35, 2, 30).m.id);
  assertConsistent(res);
});

test("4. 6 kW at 2 °C / 30 °C: the 5.34 kW unit is rejected and a larger unit is selected", () => {
  const res = selectModel({ capacity_kw: 6, sst_c: 2, ambient_c: 30 });
  assert.equal(res.status, "recommended");
  assert.notEqual(res.recommended.model, "R43/2GES-2Y");
  assert.equal(res.recommended.id, oracle(6, 2, 30).m.id);
  assert.ok(res.recommended.performance.cooling_capacity_kw >= 6);
  const rej = res.rejected.find((r) => r.model === "R43/2GES-2Y");
  assert.equal(rej.reason_code, "insufficient_capacity");
  assert.equal(rej.cooling_capacity_kw, 5.34);
  assertConsistent(res);
});

test("5. SST changes while ambient stays the same: values come from the new SST column", () => {
  const a = selectModel({ capacity_kw: 4, sst_c: 2, ambient_c: 38 });
  const b = selectModel({ capacity_kw: 4, sst_c: -10, ambient_c: 38 });
  assert.equal(a.recommended.performance.sst_c, 2);
  assert.equal(b.recommended.performance.sst_c, -10);
  assert.equal(b.recommended.id, oracle(4, -10, 38).m.id);
  assertConsistent(a); assertConsistent(b);
});

test("6. ambient changes while SST stays the same: values come from the new ambient row", () => {
  const a = selectModel({ capacity_kw: 10, sst_c: -10, ambient_c: 30 });
  const b = selectModel({ capacity_kw: 10, sst_c: -10, ambient_c: 41 });
  assert.equal(a.recommended.performance.ambient_temperature_c, 30);
  assert.equal(b.recommended.performance.ambient_temperature_c, 41);
  assert.equal(b.recommended.id, oracle(10, -10, 41).m.id);
  assertConsistent(a); assertConsistent(b);
});

test("7. both SST and ambient change (10 kW, -10 °C SST, 41 °C) -> exact-condition unit", () => {
  const res = selectModel({ capacity_kw: 10, sst_c: -10, ambient_c: 41 });
  assert.equal(res.recommended.model, "R85/4DES-5Y");
  assert.deepEqual(
    [res.recommended.performance.cooling_capacity_kw, res.recommended.performance.power_input_kw, res.recommended.performance.condensing_sdt_c],
    [10.88, 7.13, 53]
  );
  assertConsistent(res);
});

test("8. no unit has enough capacity -> no recommendation, reason given", () => {
  const res = selectModel({ capacity_kw: 1000, sst_c: -10, ambient_c: 38 });
  assert.equal(res.status, "no_match");
  assert.equal(res.recommended, null);
  assert.ok(res.no_match_reasons.some((r) => r.code === "insufficient_capacity"));
  assert.ok(res.rejected.every((r) => r.reason_code !== "insufficient_capacity" || r.cooling_capacity_kw < 1000));
});

test("9. SST not in the catalogue -> no silent nearest-value substitution", () => {
  const res = selectModel({ capacity_kw: 5, sst_c: -7, ambient_c: 38 });
  assert.equal(res.status, "no_match");
  assert.equal(res.recommended, null);
  const r = res.no_match_reasons.find((x) => x.code === "sst_not_in_catalogue");
  assert.ok(r);
  assert.deepEqual(r.nearest, { below: -10, above: -5 });
  assert.equal(res.estimates.length, 0, "estimates only on request");

  const est = selectModel({ capacity_kw: 5, sst_c: -7, ambient_c: 38 }, { include_estimates: true });
  assert.equal(est.recommended, null, "an estimate is never the recommendation");
  assert.ok(est.estimates.length > 0);
  for (const e of est.estimates) {
    assert.equal(e.performance.status, "estimate");
    assert.match(e.label, /ESTIMATE/);
    const [lo, hi] = e.basis.between;
    assert.ok(e.performance.cooling_capacity_kw <= Math.max(lo.cooling_capacity_kw, hi.cooling_capacity_kw) + 1e-9, "no extrapolation");
  }
});

test("9b. SST column printed but empty (-2 °C) is reported as such", () => {
  const res = selectModel({ capacity_kw: 5, sst_c: -2, ambient_c: 30 });
  assert.equal(res.status, "no_match");
  assert.ok(res.no_match_reasons.some((r) => r.code === "sst_column_empty"));
});

test("10. ambient not in the catalogue -> no match with the conservative suggestion", () => {
  const res = selectModel({ capacity_kw: 5, sst_c: -10, ambient_c: 35 });
  assert.equal(res.status, "no_match");
  const r = res.no_match_reasons.find((x) => x.code === "ambient_not_in_catalogue");
  assert.ok(r);
  assert.equal(r.nearest.above, 38);
  assert.match(r.suggestion, /38/);
  // above the highest rating point there is no extrapolation
  assert.equal(selectModel({ capacity_kw: 5, sst_c: -10, ambient_c: 46 }).status, "no_match");
});

test("11. missing / flagged performance data is never used", () => {
  // synthetic dataset: the cheapest unit has an incomplete record at the requested condition
  const ds = JSON.parse(JSON.stringify(D));
  const target = ds.models.find((m) => m.model === "R43/2GES-2Y");
  const rec = target.performance.find((r) => r.ambient_temperature_c === 30 && r.sst_c === 2);
  rec.power_input_kw = null;
  rec.status = "needs_review";
  const res = selectModel({ capacity_kw: 5.3, sst_c: 2, ambient_c: 30 }, { dataset: ds });
  assert.notEqual(res.recommended.model, "R43/2GES-2Y");
  assert.equal(res.rejected.find((r) => r.model === "R43/2GES-2Y").reason_code, "needs_review");

  // real catalogue: units with flagged data are never recommended under any condition
  const blocked = new Set(D.models.filter((m) => m.status !== "verified").map((m) => m.id));
  for (const amb of D.ambient_temperatures_c)
    for (const sst of D.sst_values_c)
      for (const cap of [1, 5, 10, 20, 30, 50, 80]) {
        const r = selectModel({ capacity_kw: cap, sst_c: sst, ambient_c: amb });
        if (r.recommended) assert.ok(!blocked.has(r.recommended.id));
      }

  // all data at a condition held for review -> "data incomplete"
  const ds2 = JSON.parse(JSON.stringify(D));
  ds2.models.forEach((m) => m.performance.forEach((r) => { if (r.ambient_temperature_c === 30 && r.sst_c === 2) r.status = "needs_review"; }));
  const res2 = selectModel({ capacity_kw: 1, sst_c: 2, ambient_c: 30 }, { dataset: ds2 });
  assert.equal(res2.status, "no_match");
  assert.ok(res2.no_match_reasons.some((r) => r.code === "data_incomplete"));
});

test("invalid structured input is rejected with field errors", () => {
  for (const bad of [
    { capacity_kw: "abc", sst_c: -10, ambient_c: 38 },
    { capacity_kw: -5, sst_c: -10, ambient_c: 38 },
    { capacity_kw: 5, sst_c: null, ambient_c: 38 },
    { capacity_kw: 5, sst_c: -10 },
    { capacity_kw: 5, sst_c: 40, ambient_c: 38 },
    { capacity_kw: 5, sst_c: -10, ambient_c: 38, refrigerant: "R22" },
  ]) {
    const r = selectModel(bad);
    assert.equal(r.status, "invalid_input", JSON.stringify(bad));
    assert.ok(r.errors.length > 0);
    assert.equal(r.recommended, null);
  }
});

test("exhaustive: every condition and capacity matches the oracle and is never undersized", () => {
  let checked = 0;
  for (const amb of D.ambient_temperatures_c)
    for (const sst of D.sst_values_c) {
      const caps = verifiedAt(amb, sst).map(({ r }) => r.cooling_capacity_kw);
      const probes = new Set([0.5]);
      for (const c of caps) { probes.add(c); probes.add(Math.round((c - 0.01) * 100) / 100); probes.add(Math.round((c + 0.01) * 100) / 100); }
      for (const cap of probes) {
        if (cap <= 0) continue;
        const res = selectModel({ capacity_kw: cap, sst_c: sst, ambient_c: amb });
        const o = oracle(cap, sst, amb);
        if (!o) { assert.equal(res.status, "no_match", `${cap}/${sst}/${amb}`); continue; }
        assert.equal(res.status, "recommended");
        assert.equal(res.recommended.performance.cooling_capacity_kw, o.r.cooling_capacity_kw, `${cap}/${sst}/${amb}`);
        assertConsistent(res);
        checked++;
      }
    }
  assert.ok(checked > 1000, `checked ${checked}`);
});

test("ties on capacity are broken by lower power input", () => {
  const ds = JSON.parse(JSON.stringify(D));
  const a = ds.models.find((m) => m.model === "R44/2FES-3Y").performance.find((r) => r.ambient_temperature_c === 30 && r.sst_c === 2);
  const b = ds.models.find((m) => m.model === "R64/2EES-3Y").performance.find((r) => r.ambient_temperature_c === 30 && r.sst_c === 2);
  b.cooling_capacity_kw = a.cooling_capacity_kw;
  b.power_input_kw = a.power_input_kw - 0.5;
  const res = selectModel({ capacity_kw: 6, sst_c: 2, ambient_c: 30 }, { dataset: ds });
  assert.equal(res.recommended.model, "R64/2EES-3Y");
});
