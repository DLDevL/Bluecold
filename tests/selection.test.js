/*
 * Run: npm test   (node --test)
 *
 * Reads the real Excel catalogues. Values written out here are the acceptance
 * cases and cells checked by eye; everything else is compared with a
 * brute-force search over the raw sheet.
 */
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { default: readExcel } = require("read-excel-file/node");
const { unzipSync, zipSync, strToU8, strFromU8 } = require("fflate");
const { select, selectFrom, compactResult, CATALOGUES } = require("../lib/selection-engine");
const { loadCatalogue, loadAll, toNum, leadNum } = require("../lib/catalogue-loader");
const { CATALOGUE_DIR } = require("../lib/catalogue-config");

const codes = (r) => r.warnings.map((w) => w.code);
const value = (r) => r.ratings[0].value;

// ---------------------------------------------------------------- acceptance cases
test("air cooled, 30 °C ambient, 2 °C SST: 5.3 kW and 6 kW", async () => {
  const a = await select("air_cooled", { capacity_kw: 5.3, sst_c: 2, ambient_c: 30 });
  assert.equal(a.recommended.model, "R43/2GES-2Y");
  assert.equal(value(a.recommended), 5.34);
  assert.equal(a.recommended.performance.power_kw, 2.35);
  assert.equal(a.recommended.performance.sdt_c, 48.1);
  assert.equal(a.recommended.performance.cop, 2.27);
  assert.equal(a.recommended.ratings[0].margin_pct, 0.8);
  assert.equal(a.recommended.specifications["Suction Line Connection"], '16mm (5/8")');
  assert.equal(a.alternatives.length, 2);
  assert.deepEqual(a.warnings, []);
  const b = await select("air_cooled", { capacity_kw: 6, sst_c: 2, ambient_c: 30 });
  assert.equal(b.recommended.model, "R44/2FES-3Y");
  assert.equal(value(b.recommended), 6.05);
  // exactly equal is enough
  assert.equal((await select("air_cooled", { capacity_kw: 5.34, sst_c: 2, ambient_c: 30 })).recommended.model, "R43/2GES-2Y");
});

test("a requirement above every model gives a clear message with the largest one", async () => {
  const r = await select("air_cooled", { capacity_kw: 1000, sst_c: 2, ambient_c: 30 });
  assert.equal(r.status, "no_match");
  assert.equal(r.recommended, null);
  assert.equal(r.largest_available.model, "R404/6HE-35Y");
  assert.match(r.no_match_reasons[0].message, /No model reaches 1000 kW.*R404\/6HE-35Y with 90.9 kW/);
});

test("ambient between rating points uses the next higher one; above 41 °C nothing is selected", async () => {
  const r = await select("air_cooled", { capacity_kw: 6, sst_c: -10, ambient_c: 35 });
  const at38 = await select("air_cooled", { capacity_kw: 6, sst_c: -10, ambient_c: 38 });
  assert.equal(r.recommended.performance.ambient_c, 38);
  assert.equal(r.recommended.id, at38.recommended.id);
  assert.ok(codes(r).includes("ambient_rounded_up"));
  assert.ok(!codes(at38).includes("ambient_rounded_up"));
  const hot = await select("air_cooled", { capacity_kw: 6, sst_c: -10, ambient_c: 45 });
  assert.equal(hot.status, "no_match");
  assert.match(hot.no_match_reasons[0].message, /outside the catalogue data/);
});

test("known catalogue errors are never returned, at any condition", async () => {
  const cat = await loadCatalogue("air_cooled");
  const bad = ["R135/4JE-22Y", "R270/S6F-30.2Y"];
  for (const ambient_c of cat.ambients) for (const sst_c of cat.ssts) {
    const r = selectFrom(cat, { capacity_kw: 0.5, sst_c, ambient_c });
    for (const c of r.qualifying) {
      assert.ok(!bad.includes(c.model));
      assert.ok(!(c.model === "R124/S4G-12.2Y" && ambient_c === 41 && sst_c === -35));
      assert.ok(!(c.model === "R334/6JE-25Y" && ambient_c === 30 && sst_c === -10));
    }
    if (r.largest_available) assert.ok(!bad.includes(r.largest_available.model));
  }
  // the other ratings of the two models with a single typo stay usable
  const near = selectFrom(cat, { capacity_kw: 1, sst_c: -40, ambient_c: 41 });
  assert.ok(near.qualifying.some((c) => c.model === "R124/S4G-12.2Y"));
  // and an excluded point is not used as an interpolation end either
  const mid = selectFrom(cat, { capacity_kw: 1, sst_c: -37, ambient_c: 41 });
  assert.ok(!mid.qualifying.some((c) => c.model === "R124/S4G-12.2Y"));
});

test("R104/S4T-5.2Y: both units are kept and told apart", async () => {
  const cat = await loadCatalogue("air_cooled");
  const two = cat.units.filter((u) => u.model === "R104/S4T-5.2Y");
  assert.equal(two.length, 2);
  assert.notEqual(two[0].variant, two[1].variant);
  const small = selectFrom(cat, { capacity_kw: 7.2, sst_c: -30, ambient_c: 30 }).recommended;
  assert.equal(small.model, "R104/S4T-5.2Y");
  assert.equal(small.specifications["Weight (kg)"], 277);
  assert.match(small.variant, /slide 11, 277 kg/);
});

test("interpolated SST is flagged, and needs both neighbouring columns", async () => {
  const cat = await loadCatalogue("air_cooled");
  const r = selectFrom(cat, { capacity_kw: 6, sst_c: -7, ambient_c: 38 });
  assert.equal(r.status, "recommended");
  assert.equal(r.recommended.performance.status, "interpolated");
  assert.ok(codes(r).includes("interpolated"));
  assert.deepEqual(r.conditions.between, [-5, -10]);
  const [a, b] = r.recommended.performance.between;
  assert.ok(Math.abs(value(r.recommended) - (a.capacity_kw + 0.4 * (b.capacity_kw - a.capacity_kw))) < 0.001);
  const rated = (m, s) => cat.records.some((x) => x.model === m && x.rating_condition.ambient_c === 38 && x.rating_condition.sst_c === s);
  for (const c of r.qualifying) assert.ok(rated(c.model, -5) && rated(c.model, -10));
  // -2 °C is a catalogue column, but no air cooled model is rated in it
  const empty = selectFrom(cat, { capacity_kw: 5, sst_c: -2, ambient_c: 30 });
  assert.equal(empty.status, "no_match");
  assert.equal(empty.no_match_reasons[0].nearest_sst_c, -3);
  // never extrapolated
  for (const sst_c of [3, -46]) assert.equal(selectFrom(cat, { capacity_kw: 5, sst_c, ambient_c: 30 }).no_match_reasons[0].code, "sst_outside_catalogue");
});

test("a rating that contradicts its neighbours is selectable but carries a warning", async () => {
  const r = await select("air_cooled", { capacity_kw: 6.5, sst_c: -3, ambient_c: 38 });
  assert.equal(r.recommended.model, "R44/2EES-2Y"); // 6.69 kW at 38 °C, but 6.19 kW at 30 °C
  assert.ok(codes(r).includes("suspect_rating"));
});

test("water cooled, 20 kW at -10 °C: the 22.4 kW tie goes to the lower power input", async () => {
  const r = await select("water_cooled", { capacity_kw: 20, sst_c: -10 });
  const [a, b] = r.qualifying;
  assert.deepEqual([value(a), value(b)], [22.4, 22.4]);
  assert.equal(r.recommended.id, a.id);
  assert.ok(a.performance.power_kw < b.performance.power_kw);
  assert.equal(r.recommended.performance.sdt_c, null);
  assert.match(r.warnings.map((w) => w.message).join(), /41 °C ambient/);
});

test("ammonia evaporator, 50 kW -> 871H.2; optional limits narrow the choice", async () => {
  const r = await select("ammonia_evaporator", { capacity_kw: 50 });
  assert.equal(r.recommended.model, "871H.2");
  assert.equal(value(r.recommended), 50.09);
  const f = await select("ammonia_evaporator", { capacity_kw: 50, max_length_mm: 3000, min_air_throw_m: 20, air_flow_m3h: 20000 });
  for (const c of f.qualifying) {
    assert.ok(c.specifications["Length (mm)"] <= 3000);
    assert.ok(leadNum(c.specifications["Air Throw (m)"]) >= 20);
    assert.ok(c.specifications["Air Flow (m3/hr)"] >= 20000);
  }
  assert.ok(f.rejected.some((x) => x.model === "871H.2" && x.reason_code === "filtered_out"));
  const none = await select("ammonia_evaporator", { capacity_kw: 5, max_length_mm: 10 });
  assert.equal(none.no_match_reasons[0].code, "filtered_out");
});

test("equal capacity: total fan power decides, not the power of one fan", async () => {
  // both 56 kW: 463H.2 has 2 x 0.75 kW, 1050H.5 has 5 x 0.6 kW
  const r = await select("ammonia_evaporator", { capacity_kw: 56 });
  const order = r.qualifying.map((c) => c.model);
  assert.ok(order.indexOf("463H.2") < order.indexOf("1050H.5"));
});

test("blast freezer: family filter, missing weight, misprint note", async () => {
  for (const family of ["BFZ", "BFZV", "BHN"]) {
    const r = await select("blast_freezer", { capacity_kw: 30, family });
    assert.ok(r.qualifying.length && r.qualifying.every((c) => c.model.startsWith(family)), family);
  }
  const v = await select("blast_freezer", { capacity_kw: 34, family: "BFZV" });
  assert.equal(v.recommended.specifications["Weight (kg)"], null, "not given, never 0");
  assert.ok(!("DT17k to 25degC" in v.recommended.specifications));
  const note = await select("blast_freezer", { capacity_kw: 37.6, family: "BFZ" });
  assert.equal(note.recommended.model, "BFZ650H.4/550");
  assert.match(note.warnings.map((w) => w.message).join(), /likely 41000/);
});

test("evaporative condenser: capacity rule, missing connections, text cells kept", async () => {
  const r = await select("evaporative_condenser", { capacity_kw: 1300 });
  assert.equal(r.recommended.model, "BEC 1200");
  assert.equal(r.recommended.specifications["Refrigerant Inlet"], null);
  assert.equal(r.recommended.specifications["Fan Dia (mm)"], "1000 x 3");
  assert.equal(r.alternatives.length, 1);
});

test("freon evaporator: kW only asks for air flow / surface area", async () => {
  const r = await select("freon_evaporator", { capacity_kw: 10 });
  assert.equal(r.status, "needs_input");
  assert.deepEqual(r.missing, ["air_flow_or_surface_area"]);
  assert.match(r.errors[0].message, /no cooling capacity data.*air flow.*surface area/);
});

test("freon evaporator: air flow, surface area, defrost and duplicates", async () => {
  const cat = await loadCatalogue("freon_evaporator");
  const key = (u) => u.model + JSON.stringify(u.specs);
  assert.equal(new Set(cat.units.map(key)).size, cat.units.length);
  assert.equal(cat.units.filter((u) => u.model === "BLC 645-M.3").length, 1);
  assert.ok(cat.units.every((u) => u.width_mm > 0), "a width printed as 0 is taken from the duplicate row");

  const e = selectFrom(cat, { air_flow_m3h: 5000, electric_defrost: true });
  assert.ok(e.qualifying.every((c) => /-E$/.test(c.model) && c.specifications["Electric Defrosting Total"] > 0));
  const both = selectFrom(cat, { air_flow_m3h: 5000, surface_area_m2: 40 });
  assert.equal(both.recommended.ratings.length, 2);
  for (const c of both.qualifying) for (const x of c.ratings) assert.ok(x.value >= x.required);
});

// ---------------------------------------------------------------- inputs
test("missing inputs are asked for, invalid ones are rejected", async () => {
  assert.deepEqual((await select("air_cooled", { capacity_kw: 5 })).missing, ["sst_c", "ambient_c"]);
  assert.deepEqual((await select("water_cooled", { capacity_kw: 5 })).missing, ["sst_c"]);
  for (const bad of [{ capacity_kw: "abc" }, { capacity_kw: -5 }, { sst_c: 40 }, { refrigerant: "R22" }]) {
    const r = await select("air_cooled", { capacity_kw: 5, sst_c: -10, ambient_c: 38, ...bad });
    assert.equal(r.status, "invalid_input", JSON.stringify(bad));
    assert.equal(r.recommended, null);
  }
  await assert.rejects(select("toaster", {}), /Unknown catalogue/);
});

test("number parsing never invents a value from text", () => {
  assert.deepEqual(["12", " 5.5 ", "-3", "1 1/8", "N/A", "710 x 2", "", null, "50X2Nos."].map(toNum), [12, 5.5, -3, null, null, null, null, null, null]);
  assert.deepEqual(["30 °C", "12mX2", "N/A", 7].map(leadNum), [30, 12, null, 7]);
});

// ---------------------------------------------------------------- against the raw sheets
test("every catalogue matches a brute-force search of its raw sheet", async () => {
  let checked = 0;
  for (const cat of await loadAll()) {
    const cfg = CATALOGUES[cat.id];
    const rows = (await readExcel(path.join(CATALOGUE_DIR, cfg.file))).find((s) => s.sheet === cfg.sheet).data;
    const rated = cfg.layout === "rated";
    const body = rows.slice(rated ? 4 : 3);
    const data = body.slice(0, body.findIndex((r) => r[0] === null));
    const cases = [];
    if (rated) {
      for (const amb of cat.ambients) rows[3].forEach((sst, c) => {
        if (typeof sst !== "number") return;
        const skip = (m) => ["R135/4JE-22Y", "R270/S6F-30.2Y"].includes(m) || (m === "R124/S4G-12.2Y" && amb === 41 && sst === -35) || (m === "R334/6JE-25Y" && amb === 30 && sst === -10);
        cases.push({ params: { sst_c: sst, ambient_c: amb }, key: "capacity_kw", values: data.filter((r) => r[1] === `${amb} °C` && r[2] === "Cooling Capacity" && r[c] !== null && !skip(r[0])).map((r) => r[c]) });
      });
    } else {
      const key = cfg.metrics[0];
      cases.push({ params: {}, key, values: data.map((r) => r[rows[2].indexOf(cfg.columns[key])]) });
    }
    for (const { params, key, values } of cases)
      for (const v of new Set(values)) for (const need of [v, v - 0.01, v + 0.01]) {
        const want = values.filter((x) => x >= need - 1e-9).sort((a, b) => a - b)[0];
        const r = selectFrom(cat, { ...params, [key]: need });
        if (want === undefined) assert.equal(r.status, "no_match");
        else {
          assert.equal(value(r.recommended), want, `${cat.id} ${JSON.stringify(params)} ${need}`);
          for (const a of r.alternatives) assert.ok(value(a) >= want);
        }
        checked++;
      }
  }
  assert.ok(checked > 5000, `checked ${checked}`);
});

test("changing a cell in the Excel file changes the answer, without a restart", async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "bluecold-"));
  try {
    const name = CATALOGUES.evaporative_condenser.file, file = path.join(dir, name);
    const original = fs.readFileSync(path.join(CATALOGUE_DIR, name));
    fs.writeFileSync(file, original);
    assert.equal((await select("evaporative_condenser", { capacity_kw: 500 }, { dir })).recommended.model, "BEC 400");
    const zip = unzipSync(original);
    const sheet = Object.keys(zip).find((k) => /worksheets\/sheet1\.xml$/.test(k));
    const xml = strFromU8(zip[sheet]);
    const edited = xml.replace(/(<c r="B5"[^>]*><v>)470(<\/v>)/, "$1505$2"); // BEC 300: 470 -> 505 kW
    assert.notEqual(edited, xml);
    zip[sheet] = strToU8(edited);
    fs.writeFileSync(file, zipSync(zip));
    fs.utimesSync(file, new Date(), new Date(Date.now() + 5000));
    const r = await select("evaporative_condenser", { capacity_kw: 500 }, { dir });
    assert.equal(r.recommended.model, "BEC 300");
    assert.equal(value(r.recommended), 505);
    await assert.rejects(select("air_cooled", {}, { dir }), /was not found/);
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});

test("the browser gets a short list of rejected models, with counts", async () => {
  const r = await select("ammonia_evaporator", { capacity_kw: 200 });
  const c = compactResult(r);
  assert.ok(c.rejected.length <= 40);
  assert.equal(c.rejected_counts.insufficient_capacity, r.rejected.length);
  assert.equal(c.qualifying_count, r.qualifying.length);
});

test("power input and SDT limits are checked at the operating conditions", async () => {
  const job = { capacity_kw: 6, sst_c: -10, ambient_c: 38 };
  const all = (await select("air_cooled", job)).qualifying;
  for (const [key, field] of [["max_power_kw", "power_kw"], ["max_sdt_c", "sdt_c"]]) {
    const values = all.map((c) => c.performance[field]).sort((a, b) => a - b);
    for (const limit of [values[0], values[Math.floor(values.length / 2)]]) {
      const r = await select("air_cooled", { ...job, [key]: limit });
      const expected = all.filter((c) => c.performance[field] <= limit);
      assert.deepEqual(r.qualifying.map((c) => c.id), expected.map((c) => c.id), `${key} ${limit}`);
      assert.equal(r.recommended.id, expected[0].id);
    }
    const none = await select("air_cooled", { ...job, [key]: 0.5 });
    assert.equal(none.status, "no_match");
    const hint = none.no_match_reasons.find((x) => x.code === "limit_too_low");
    assert.ok(hint.message.includes(`${values[0]} `), hint.message); // the lowest limit that works
  }
  const fans = await select("ammonia_evaporator", { capacity_kw: 50, max_power_kw: 2 });
  assert.ok(fans.qualifying.length && fans.qualifying.every((c) => c.performance.total_fan_power_kw <= 2));
  const water = await select("water_cooled", { capacity_kw: 20, sst_c: -10, max_sdt_c: 45 });
  assert.ok(water.warnings.some((w) => w.code === "input_not_used"));
});
