// Conversation behaviour of the site chat: values carried between messages,
// model-number questions, and no guessing of unlabelled numbers.
process.env.AI_DISABLED = "1";
const test = require("node:test");
const assert = require("node:assert/strict");
const { parseRequirements, detectCatalogue } = require("../lib/nl-parser");
const { select, findUnits } = require("../lib/selection-engine");

async function converse(messages) {
  let context = null, last;
  for (const text of messages) { last = await parseRequirements(text, { useAI: false, context }); context = last.params; }
  return last;
}

test("values given one message at a time are combined", async () => {
  const p = await converse(["I need a 6 kW air cooled condensing unit", "SST -10", "38"]);
  assert.deepEqual(p.missing, []);
  assert.equal((await select(p.params.catalogue, p.params)).recommended.model, "R63/2CES-3Y");
});

test("a new value replaces only that value", async () => {
  const p = await converse(["6 kW at -10 SST and 38 ambient", "make it 8 kW", "what about 41 ambient"]);
  assert.deepEqual([p.params.capacity_kw, p.params.sst_c, p.params.ambient_c], [8, -10, 41]);
  assert.equal((await select(p.params.catalogue, p.params)).recommended.model, "R85/4EES-6Y");
});

test("an unlabelled number is not guessed when it could be more than one value", async () => {
  let p = await converse(["I need 6 kW", "-10"]);
  assert.equal(p.params.sst_c, null);
  assert.equal(p.params.ambient_c, null);
  p = await converse(["8 kW at -10 SST and 38 ambient", "-7"]);
  assert.ok(p.ambiguities.length, "must ask which value -7 is");
});

test("model numbers are found in questions, in any catalogue, whole token only", async () => {
  const models = async (t) => (await findUnits(t)).map((u) => u.model);
  assert.deepEqual(await models("Is R63/2CES-3Y enough?"), ["R63/2CES-3Y"]);
  assert.deepEqual(await models("specs of r43/2ges-2y please"), ["R43/2GES-2Y"]);
  assert.deepEqual(await models("R44/2FES-3YX"), []);
  assert.deepEqual(await models("specs of 871h.2."), ["871H.2"]);
  assert.deepEqual(await models("BLC 430-M.1 -E"), ["BLC 430-M.1 -E"]);
  assert.deepEqual(await models("BFZ650-M.2/550"), ["BFZ650-M.2/550"]);
  assert.deepEqual(await models("bec500"), ["BEC 500"]);
  const [u] = await findUnits("R63/2CES-3Y", { sst_c: -10, ambient_c: 38 });
  assert.equal(u.at_condition.capacity_kw, 6.97);
  const [v] = await findUnits("R63/2CES-3Y", { sst_c: -2, ambient_c: 38 });
  assert.equal(v.at_condition.status, "not_rated");
});

test("a model the user names is rejected with a reason when it is too small", async () => {
  const p = await converse(["8 kW at -10 SST and 38 ambient", "Is R63/2CES-3Y enough?"]);
  assert.deepEqual(p.stated, ["catalogue"]);
  const r = await select(p.params.catalogue, p.params);
  assert.equal(r.rejected.find((x) => x.model === "R63/2CES-3Y").reason_code, "insufficient_capacity");
});

test("the catalogue is read from the user's wording", () => {
  const cases = {
    "air cooled condensing unit 6 kW": "air_cooled", "condensing unit 6 kW": "air_cooled", "water-cooled unit, 20 kW": "water_cooled",
    "water cooled condensing unit": "water_cooled", "ammonia evaporator 50 kW": "ammonia_evaporator", "NH3 air cooler": "ammonia_evaporator",
    "blast freezer 40 kW": "blast_freezer", "blast chiller": "blast_freezer", "evaporative condenser for an ammonia plant": "evaporative_condenser",
    "freon evaporator": "freon_evaporator", "unit cooler 5000 m3/hr": "freon_evaporator", "condensing unit for a blast freezer": "air_cooled",
    "6 kW, evaporator temperature -10": null, "evaporator 20 kW": null, "ammonia blast freezer": null, "air cooled condenser": null,
  };
  for (const [t, id] of Object.entries(cases)) assert.equal(detectCatalogue(t).catalogue, id, t);
});

test("an unclear product is asked about, with the possible ones", async () => {
  const ids = async (t) => (await parseRequirements(t, { useAI: false })).catalogue_options.map((o) => o.id);
  assert.deepEqual(await ids("6 kW at -10 SST"), ["air_cooled", "water_cooled"]);
  assert.deepEqual(await ids("evaporator 20 kW"), ["ammonia_evaporator", "freon_evaporator", "blast_freezer"]);
  assert.equal((await ids("I need 6 kW")).length, 6);
  const p = await converse(["evaporator 20 kW", "Ammonia Evaporator"]);
  assert.deepEqual([p.params.catalogue, p.params.capacity_kw, p.missing], ["ammonia_evaporator", 20, []]);
});

test("freon with only a kW value asks for air flow or surface area, then selects", async () => {
  let p = await converse(["freon evaporator 10 kW"]);
  assert.deepEqual(p.missing, ["air_flow_or_surface_area"]);
  assert.match(p.clarification, /no cooling capacity data/);
  p = await converse(["freon evaporator 10 kW", "20,000 m3/hr with electric defrost"]);
  assert.deepEqual([p.missing, p.params.air_flow_m3h, p.params.electric_defrost], [[], 20000, true]);
});

test("size limits are read with their units and dropped when the product changes", async () => {
  const p = await converse(["ammonia evaporator 50 kW, max length 3 m, 1200 mm high, min air throw 20 m"]);
  assert.deepEqual([p.params.capacity_kw, p.params.max_length_mm, p.params.max_height_mm, p.params.min_air_throw_m], [50, 3000, 1200, 20]);
  const q = await converse(["ammonia evaporator 50 kW, max length 3 m", "what about a blast freezer?"]);
  assert.deepEqual([q.params.catalogue, q.params.capacity_kw, q.params.max_length_mm], ["blast_freezer", 50, null]);
});

test("a new capacity without a unit replaces the old one (reported: 5.81 kW offered for 7.24)", async () => {
  const p = await converse(["water cooled condensing unit 5.3 kW at 0 SST", "i want a model which is suitable for handling the cooling capactiy of 7.24 at 0.0 sst AT TEMPERATURE 41 DEGREE"]);
  assert.deepEqual([p.params.catalogue, p.params.capacity_kw, p.params.sst_c, p.params.ambient_c], ["water_cooled", 7.24, 0, 41]);
  assert.deepEqual([p.missing, p.ambiguities], [[], []]);
  const r = await select(p.params.catalogue, p.params);
  assert.ok(r.recommended.ratings[0].value >= 7.24);
  assert.equal(r.recommended.model, "BWCI073H/2FES-2Y"); // 7.24 kW exactly
});

test("capacity without kW is read for every product", async () => {
  for (const [t, v] of [
    ["ammonia evaporator cooling capacity 50", 50], ["blast freezer, 40 capacity", 40], ["evaporative condenser with heat load of 800", 800],
    ["condensing unit capacity 7.24, SST -10, ambient 38", 7.24], ["water cooled unit load = 12.5 at -5 sst", 12.5],
  ]) {
    const p = await converse(["ammonia evaporator 5 kW", t]);
    assert.equal(p.params.capacity_kw, v, t);
    assert.deepEqual(p.ambiguities, [], t);
  }
});

test("a number that is not understood is asked about, never replaced by an older value", async () => {
  for (const [first, then] of [
    ["water cooled condensing unit 5.3 kW at 0 SST", "now give me one for 7.24 at 0 sst"], ["ammonia evaporator 20 kW", "make it 50 please"],
    ["blast freezer 20 kW", "i need 45 instead"], ["evaporative condenser 400 kW", "what about 900"], ["freon evaporator 5000 m3/hr", "i want 9000"],
  ]) assert.ok((await converse([first, then])).ambiguities.length, then);
  // and the next message can settle it
  const p = await converse(["ammonia evaporator 20 kW", "make it 50 please", "50 kW"]);
  assert.deepEqual([p.params.catalogue, p.params.capacity_kw, p.ambiguities], ["ammonia_evaporator", 50, []]);
});

test("a catalogue chosen from the list is used, whatever the message says", async () => {
  const ask = (text, catalogue, context = null) => parseRequirements(text, { useAI: false, catalogue, context });
  let p = await ask("50 kW", "ammonia_evaporator");
  assert.deepEqual([p.params.catalogue, p.params.capacity_kw, p.missing, p.notes], ["ammonia_evaporator", 50, [], []]);
  p = await ask("condensing unit 20 kW at -10 SST", "water_cooled"); // generic wording is no conflict
  assert.deepEqual([p.params.catalogue, p.missing, p.notes], ["water_cooled", [], []]);
  p = await ask("ammonia evaporator 50 kW", "blast_freezer");
  assert.equal(p.params.catalogue, "blast_freezer");
  assert.match(p.notes.join(" "), /catalogue you chose: Blast Freezer/);
  p = await ask("evaporator 20 kW", "ammonia_evaporator");
  assert.deepEqual([p.missing, p.catalogue_options], [[], []]);
  // switching keeps the capacity but not the limits of the previous product
  const before = await ask("50 kW, max length 3 m", "ammonia_evaporator");
  p = await ask("same capacity please", "blast_freezer", before.params);
  assert.deepEqual([p.params.catalogue, p.params.capacity_kw, p.params.max_length_mm], ["blast_freezer", 50, null]);
});

test("power input and condensing temperature limits are not read as capacity, SST or ambient", async () => {
  const base = "air cooled 6 kW at -10 SST and 38 ambient, ";
  for (const [t, power, sdt] of [
    ["power input below 4 kW", 4, null], ["max power input 4", 4, null], ["power consumption should not exceed 3500 W", 3.5, null], ["4 kW power input", 4, null],
    ["max SDT 50", null, 50], ["condensing temperature under 50 degree C", null, 50], ["condensing sst 50", null, 50], ["50 °C SDT", null, 50],
    ["power input max 4 kW and SDT not more than 50", 4, 50],
  ]) {
    for (const text of [base + t, t + ", " + base]) {
      const p = await parseRequirements(text, { useAI: false });
      assert.deepEqual([p.params.capacity_kw, p.params.sst_c, p.params.ambient_c, p.params.max_power_kw, p.params.max_sdt_c, p.ambiguities], [6, -10, 38, power, sdt, []], text);
    }
  }
  let p = await parseRequirements("air cooled, power input below 4 kW", { useAI: false });
  assert.deepEqual([p.params.capacity_kw, p.missing], [null, ["capacity_kw", "sst_c", "ambient_c"]]);
  p = await parseRequirements("45 SDT 38 ambient -10 SST 6 kW", { useAI: false });
  assert.deepEqual([p.params.max_sdt_c, p.params.ambient_c, p.params.sst_c], [45, 38, -10]);
  p = await converse([base, "power input below 4 kW"]);
  assert.deepEqual([p.params.capacity_kw, p.params.max_power_kw], [6, 4]);
});
