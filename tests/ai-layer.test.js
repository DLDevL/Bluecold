/*
 * Natural-language parsing and explanation guard rails.
 * The AI client is stubbed: no network calls are made.
 */
const test = require("node:test");
const assert = require("node:assert/strict");
const ai = require("../lib/ai-client");
const { parseRules, parseRequirements } = require("../lib/nl-parser");
const { explain, templateExplanation, groundedCheck, facts } = require("../lib/explainer");
const { select } = require("../lib/selection-engine");

function withAI(reply, fn) {
  const orig = { enabled: ai.aiEnabled, call: ai.structuredCall };
  ai.aiEnabled = () => true;
  ai.structuredCall = async () => (typeof reply === "function" ? reply() : reply);
  return Promise.resolve(fn()).finally(() => { ai.aiEnabled = orig.enabled; ai.structuredCall = orig.call; });
}

test("rule parser reads common phrasings", () => {
  const cases = [
    ["I need a 6 kW unit at minus 10 SST and 38 degree ambient", 6, -10, 38],
    ["I need 6 kW at -10°C SST and 38°C ambient.", 6, -10, 38],
    ["5.3kW, SST 2°C, ambient 30 °C, R404A", 5.3, 2, 30],
    ["10 kw -10 sst 41 ambient", 10, -10, 41],
    ["SST -10 ambient 38 capacity 6kw", 6, -10, 38],
    ["evaporating temperature of -25°C and outdoor 41, 20 kW R404a", 20, -25, 41],
  ];
  for (const [t, c, s, a] of cases) assert.deepEqual([parseRules(t).params.capacity_kw, parseRules(t).params.sst_c, parseRules(t).params.ambient_c], [c, s, a], t);
  const tr = parseRules("3 TR at -25 evaporating, ambient 41");
  assert.equal(tr.params.capacity_kw, 10.551);
  assert.match(tr.notes[0], /Converted 3 TR/);
});

test("12. invalid or incomplete natural-language input asks for clarification", async () => {
  const r1 = await parseRequirements("I need a condensing unit", { useAI: false });
  assert.deepEqual(r1.missing, ["capacity_kw", "sst_c", "ambient_c"]);
  assert.ok(r1.clarification);

  const r2 = await parseRequirements("6 kW for my cold room at 2 °C, ambient 38", { useAI: false });
  assert.deepEqual(r2.missing, ["sst_c"]);
  assert.match(r2.clarification, /room or product temperature is not the evaporating temperature/);

  const r3 = await parseRequirements("need R43/2GES-2Y", { useAI: false });
  assert.equal(r3.params.capacity_kw, null, "model numbers are not read as capacities");
});

test("AI parse: values are used only when they can be traced to the user's text", async () => {
  await withAI({ capacity_value: 6, capacity_unit: "kW", sst_c: -10, ambient_c: 38, refrigerant: "R404A", room_temperature_mentioned: false, ambiguities: [] }, async () => {
    const r = await parseRequirements("six kilowatts... actually 6 kW at minus 10 SST, 38 ambient");
    assert.equal(r.source, "ai");
    const { catalogue, capacity_kw, sst_c, ambient_c, refrigerant } = r.params;
    assert.deepEqual({ catalogue, capacity_kw, sst_c, ambient_c, refrigerant }, { catalogue: "air_cooled", capacity_kw: 6, sst_c: -10, ambient_c: 38, refrigerant: "R404a" });
    assert.deepEqual(r.missing, []);
  });
  // hallucinated ambient (45 is not in the text) is dropped and the user is asked
  await withAI({ capacity_value: 6, capacity_unit: "kW", sst_c: -10, ambient_c: 45, refrigerant: null, room_temperature_mentioned: false, ambiguities: [] }, async () => {
    const r = await parseRequirements("air cooled unit, 6 kW at -10 SST");
    assert.equal(r.params.ambient_c, null);
    assert.ok(r.missing.includes("ambient_c"));
  });
  // AI and rules disagree -> not resolved silently
  await withAI({ capacity_value: 6, capacity_unit: "kW", sst_c: -38, ambient_c: 10, refrigerant: null, room_temperature_mentioned: false, ambiguities: [] }, async () => {
    const r = await parseRequirements("6 kW, SST -10, ambient 38");
    assert.ok(r.ambiguities.length > 0);
    assert.equal(r.params.sst_c, null);
  });
  // AI failure falls back to the rule parser
  await withAI(() => { throw new Error("network down"); }, async () => {
    const r = await parseRequirements("6 kW at -10 SST and 38 ambient");
    assert.equal(r.source, "rules");
    assert.deepEqual([r.params.capacity_kw, r.params.sst_c, r.params.ambient_c], [6, -10, 38]);
  });
});

test("explanations use only facts from the selection result", async () => {
  const res = await select("air_cooled", { capacity_kw: 6, sst_c: 2, ambient_c: 30 });
  const t = templateExplanation(res);
  assert.match(t, new RegExp(res.recommended.model.replace(/[/.]/g, "\\$&")));
  assert.match(t, /6\.05 kW/);

  const f = facts(res);
  assert.equal(groundedCheck(`${res.recommended.model} gives 6.05 kW at 2 °C SST and 30 °C ambient.`, f), null);
  assert.match(groundedCheck("R99/FAKE-1Y would also work.", f), /unknown model/);
  assert.match(groundedCheck(`${res.recommended.model} gives 7.25 kW.`, f), /number 7.25/);

  // an AI explanation that invents a capacity is discarded in favour of the template
  await withAI({ explanation: `${res.recommended.model} delivers 9.99 kW.` }, async () => {
    const ex = await explain(res);
    assert.equal(ex.source, "template");
    assert.equal(ex.text, t);
  });
  await withAI({ explanation: `${res.recommended.model} is the smallest unit with at least 6 kW at 2 °C SST and 30 °C ambient: it gives 6.05 kW.` }, async () => {
    const ex = await explain(res);
    assert.equal(ex.source, "ai");
  });
});

test("no-match explanation states the required message", async () => {
  const res = await select("air_cooled", { capacity_kw: 1000, sst_c: -10, ambient_c: 38 });
  assert.match(templateExplanation(res), /No suitable model was found in the available BLUECOLD air cooled condensing unit catalogue/);
});

test("explanations are checked against every catalogue's model numbers", async () => {
  const res = await select("ammonia_evaporator", { capacity_kw: 50 });
  const f = facts(res);
  assert.equal(groundedCheck("871H.2 gives 50.09 kW with 32940 m3/hr.", f), null);
  assert.match(groundedCheck("871H.9 would also work.", f), /unknown model/);
  assert.match(groundedCheck("Try BFZ650-M.2 instead.", f), /unknown model/);
});
