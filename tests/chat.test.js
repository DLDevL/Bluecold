// Conversation behaviour of the site chat: values carried between messages,
// model-number questions, and no guessing of unlabelled numbers.
process.env.AI_DISABLED = "1";
const test = require("node:test");
const assert = require("node:assert/strict");
const { parseRequirements } = require("../lib/nl-parser");
const { selectModel, findUnits } = require("../lib/selection-engine");

async function converse(messages) {
  let context = null, last;
  for (const text of messages) { last = await parseRequirements(text, { useAI: false, context }); context = last.params; }
  return last;
}

test("values given one message at a time are combined", async () => {
  const p = await converse(["I need 6 kW", "SST -10", "38"]);
  assert.deepEqual(p.missing, []);
  assert.equal(selectModel(p.params).recommended.model, "R63/2CES-3Y");
});

test("a new value replaces only that value", async () => {
  const p = await converse(["6 kW at -10 SST and 38 ambient", "make it 8 kW", "what about 41 ambient"]);
  assert.deepEqual([p.params.capacity_kw, p.params.sst_c, p.params.ambient_c], [8, -10, 41]);
  assert.equal(selectModel(p.params).recommended.model, "R85/4EES-6Y");
});

test("an unlabelled number is not guessed when it could be more than one value", async () => {
  let p = await converse(["I need 6 kW", "-10"]);
  assert.equal(p.params.sst_c, null);
  assert.equal(p.params.ambient_c, null);
  p = await converse(["8 kW at -10 SST and 38 ambient", "-7"]);
  assert.ok(p.ambiguities.length, "must ask which value -7 is");
});

test("model numbers are found in questions, whole token only", () => {
  assert.deepEqual(findUnits("Is R63/2CES-3Y enough?").map((u) => u.model), ["R63/2CES-3Y"]);
  assert.deepEqual(findUnits("specs of r43/2ges-2y please").map((u) => u.model), ["R43/2GES-2Y"]);
  assert.deepEqual(findUnits("R44/2FES-3YX").map((u) => u.model), []);
  const [u] = findUnits("R63/2CES-3Y", { sst_c: -10, ambient_c: 38 });
  assert.equal(u.at_condition.cooling_capacity_kw, 6.97);
  const [v] = findUnits("R63/2CES-3Y", { sst_c: -7, ambient_c: 38 });
  assert.equal(v.at_condition.status, "not_rated");
});

test("a model the user names is rejected with a reason when it is too small", async () => {
  const p = await converse(["8 kW at -10 SST and 38 ambient", "Is R63/2CES-3Y enough?"]);
  const r = selectModel(p.params);
  const rej = r.rejected.find((x) => x.model === "R63/2CES-3Y");
  assert.equal(rej.reason_code, "insufficient_capacity");
});
