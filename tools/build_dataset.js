#!/usr/bin/env node
/*
 * Build the runtime catalogue dataset from the raw PDF extraction.
 *
 *   input : data/catalogue/r404a-extracted.json   (tools/extract_catalogue.py)
 *   review: data/catalogue/manual-review.json      (human decisions on anomalies)
 *   output: data/catalogue/r404a-single-stage.json (used by lib/selection-engine.js)
 *           data/catalogue/VERIFICATION_REPORT.md
 *
 * Values are copied exactly as printed. Nothing is estimated or corrected.
 * Automatic engineering sanity checks flag implausible catalogue entries;
 * any performance record with a flag gets status "needs_review" and the
 * selection engine will not recommend it.
 */
const fs = require("fs");
const path = require("path");

const DIR = path.join(__dirname, "..", "data", "catalogue");
const raw = JSON.parse(fs.readFileSync(path.join(DIR, "r404a-extracted.json"), "utf8"));
const review = JSON.parse(fs.readFileSync(path.join(DIR, "manual-review.json"), "utf8"));

const SECTION = "Air Cooled Condensing Unit with Single Stage Bitzer Compressor (R404a)";

// ---- assign stable ids (the printed model number is not unique in the PDF)
const seen = {};
const models = raw.models.map((m, idx) => {
  seen[m.model] = (seen[m.model] || 0) + 1;
  const id = `${m.model}#p${m.source_page}-${seen[m.model]}`;
  return { ...m, id, index: idx };
});

const flags = []; // {id, ambient, sst, field, reason, source}
const flag = (m, r, field, reason, source = "auto") =>
  flags.push({ id: m.id, model: m.model, page: m.source_page, ambient: r ? r.ambient_temperature_c : null, sst: r ? r.sst_c : null, field, reason, source });

for (const m of models) {
  const by = (amb) => m.performance.filter((r) => r.ambient_temperature_c === amb).sort((a, b) => b.sst_c - a.sst_c);

  for (const amb of m.ambients) {
    const rows = by(amb);
    rows.forEach((r, i) => {
      // missing values inside a record
      for (const f of ["cooling_capacity_kw", "power_input_kw", "condensing_sdt_c"])
        if (r[f] === null) flag(m, r, f, "value missing in catalogue");

      // condensing SDT must be above ambient and physically plausible
      if (r.condensing_sdt_c !== null && (r.condensing_sdt_c > 70 || r.condensing_sdt_c < amb))
        flag(m, r, "condensing_sdt_c", `condensing SDT ${r.condensing_sdt_c} °C is not plausible at ${amb} °C ambient`);

      // COP sanity: an air-cooled unit cannot draw more power than ~3x its capacity at these SSTs,
      // and cannot exceed COP ~6.
      if (r.cooling_capacity_kw && r.power_input_kw) {
        const cop = r.cooling_capacity_kw / r.power_input_kw;
        if (cop < 0.3 || cop > 6)
          flag(m, r, "power_input_kw", `capacity/power ratio ${cop.toFixed(2)} is outside the plausible range`);
      }

      // power input must not jump up as SST falls (same model, same ambient)
      const prevP = rows[i - 1];
      if (prevP && r.power_input_kw !== null && prevP.power_input_kw !== null && r.power_input_kw > prevP.power_input_kw * 1.25)
        flag(m, r, "power_input_kw", `power input jumps from ${prevP.power_input_kw} kW at ${prevP.sst_c} °C to ${r.power_input_kw} kW at the lower SST ${r.sst_c} °C`);

      // capacity should not rise materially with a hotter ambient (same model, same SST)
      const cooler = m.performance.find((q) => q.sst_c === r.sst_c && q.ambient_temperature_c < amb &&
        q.ambient_temperature_c === Math.max(...m.ambients.filter((a) => a < amb)));
      if (cooler && cooler.cooling_capacity_kw && r.cooling_capacity_kw > cooler.cooling_capacity_kw * 1.05)
        flag(m, r, "cooling_capacity_kw", `capacity at ${amb} °C ambient (${r.cooling_capacity_kw} kW) exceeds the ${cooler.ambient_temperature_c} °C ambient value (${cooler.cooling_capacity_kw} kW) by more than 5%`);

      // capacity must fall as SST falls (same model, same ambient)
      const prev = rows[i - 1];
      if (prev && r.cooling_capacity_kw !== null && prev.cooling_capacity_kw !== null) {
        if (r.cooling_capacity_kw > prev.cooling_capacity_kw) {
          // either neighbour may be the misprint: hold back both
          const why = `capacity rises from ${prev.cooling_capacity_kw} kW at ${prev.sst_c} °C to ${r.cooling_capacity_kw} kW at the lower SST ${r.sst_c} °C`;
          flag(m, r, "cooling_capacity_kw", why);
          flag(m, prev, "cooling_capacity_kw", why);
        }
        // sudden collapse: less than 45% of the neighbouring warmer column, where neighbours are close
        const next = rows[i + 1];
        if (next && next.cooling_capacity_kw !== null && r.cooling_capacity_kw < 0.6 * next.cooling_capacity_kw)
          flag(m, r, "cooling_capacity_kw", `capacity ${r.cooling_capacity_kw} kW is lower than the next colder SST (${next.cooling_capacity_kw} kW at ${next.sst_c} °C)`);
      }
    });
  }
}

// ---- duplicate printed model numbers
const counts = {};
models.forEach((m) => (counts[m.model] = (counts[m.model] || 0) + 1));
for (const m of models)
  if (counts[m.model] > 1)
    flags.push({ id: m.id, model: m.model, page: m.source_page, ambient: null, sst: null, field: "model", reason: `model number "${m.model}" is printed for ${counts[m.model]} different units in the catalogue`, source: "auto" });

// ---- manual review decisions (from visual inspection of the PDF)
for (const d of review.decisions) {
  const targets = models.filter((m) => m.id === d.id);
  if (!targets.length) throw new Error(`manual-review.json: unknown id ${d.id}`);
  flags.push({ id: d.id, model: targets[0].model, page: targets[0].source_page, ambient: d.ambient ?? null, sst: d.sst ?? null, field: d.field, reason: d.reason, source: "manual", scope: d.scope });
}

// ---- apply flags: a flagged record (or a whole flagged unit) is never used for selection
const out = models.map((m) => {
  const unitFlags = flags.filter((f) => f.id === m.id && (f.ambient === null || f.scope === "unit"));
  const unitBlocked = unitFlags.length > 0;
  const note = review.notes[m.model] || review.page_notes[String(m.source_page)] || null;
  return {
    id: m.id,
    model: m.model,
    model_as_printed: m.model_as_printed,
    refrigerant: "R404a",
    compressor_type: "Single Stage Bitzer",
    catalogue_section: SECTION,
    catalogue_note: note,
    source: { document: raw.source, page: m.source_page },
    status: unitBlocked ? "needs_review" : "verified",
    unit_flags: unitFlags.map((f) => f.reason),
    specifications: m.specifications || {
      suction_connection: null, discharge_connection: null, weight_kg: null, length_mm: null, width_mm: null, height_mm: null,
    },
    performance: m.performance.map((r) => {
      const rf = flags.filter((f) => f.id === m.id && f.ambient === r.ambient_temperature_c && f.sst === r.sst_c);
      const complete = r.cooling_capacity_kw !== null && r.power_input_kw !== null && r.condensing_sdt_c !== null;
      return {
        ...r,
        status: unitBlocked || rf.length || !complete ? "needs_review" : "verified",
        flags: rf.map((f) => f.reason),
      };
    }),
  };
});

const ambients = [...new Set(out.flatMap((m) => m.performance.map((r) => r.ambient_temperature_c)))].sort((a, b) => a - b);
const ssts = [...new Set(out.flatMap((m) => m.performance.map((r) => r.sst_c)))].sort((a, b) => b - a);
// columns printed in the table headers, including columns that hold no data for any unit
const sstPrinted = [...new Set(raw.models.flatMap((m) => m.sst_columns))].sort((a, b) => b - a);

const dataset = {
  schema_version: 1,
  title: SECTION,
  source: { document: raw.source, pages: raw.pages, extraction: "PDF text layer, assigned to cells by coordinates; cross-checked against the drawn table grid (tools/verify_extraction.py)" },
  generated: new Date().toISOString().slice(0, 10),
  units: { cooling_capacity_kw: "kW", power_input_kw: "kW", condensing_sdt_c: "°C", sst_c: "°C", ambient_temperature_c: "°C", weight_kg: "kg", length_mm: "mm", width_mm: "mm", height_mm: "mm" },
  refrigerants: ["R404a"],
  ambient_temperatures_c: ambients,
  sst_values_c: ssts,
  sst_columns_printed_c: sstPrinted,
  models: out,
};
fs.writeFileSync(path.join(DIR, "r404a-single-stage.json"), JSON.stringify(dataset, null, 1));

// ---- human-readable report
const recs = out.flatMap((m) => m.performance);
const lines = [];
lines.push(`# Catalogue extraction & verification report`, "");
lines.push(`Source: **${raw.source}**, pages ${raw.pages[0]}–${raw.pages[raw.pages.length - 1]}.`, "");
lines.push(`- Unit blocks extracted: **${out.length}** (${new Set(out.map((m) => m.model)).size} distinct printed model numbers)`);
lines.push(`- Performance records (model × ambient × SST): **${recs.length}**`);
lines.push(`- Verified records usable for selection: **${recs.filter((r) => r.status === "verified").length}**`);
lines.push(`- Records held back for manual review: **${recs.filter((r) => r.status === "needs_review").length}**`);
lines.push(`- Ambient temperatures: ${ambients.join(", ")} °C`);
lines.push(`- SST values with data: ${ssts.join(", ")} °C`);
lines.push(`- SST columns printed but empty for every unit: ${sstPrinted.filter((x) => !ssts.includes(x)).join(", ") || "none"} °C`, "");
lines.push(`## How the data was verified`, "");
lines.push(`1. Values are read from the PDF's text layer (exact digits as printed — no OCR guessing).`);
lines.push(`2. Each value is placed in its SST column by the nearest header (tools/extract_catalogue.py).`);
lines.push(`3. Independently, each value is placed by the drawn cell borders of the table (tools/verify_extraction.py). Both methods must agree for every value.`);
lines.push(`4. Engineering sanity checks (tools/build_dataset.js): capacity must fall as SST falls, SDT must be above ambient and ≤ 70 °C, capacity/power ratio must be plausible, model numbers must be unique.`);
lines.push(`5. Flagged entries were inspected visually against the rendered PDF pages; decisions are recorded in data/catalogue/manual-review.json.`, "");
lines.push(`## Items needing manual verification`, "");
lines.push(`These are kept in the dataset exactly as printed but are **never used for a recommendation** until someone confirms them against the manufacturer's source data.`, "");
lines.push(`| Unit | Page | Ambient | SST | Field | Reason |`, `|---|---|---|---|---|---|`);
for (const f of flags) lines.push(`| ${f.model} | ${f.page} | ${f.ambient ?? "all"} | ${f.sst ?? "all"} | ${f.field} | ${f.reason}${f.source === "manual" ? " *(manual)*" : ""} |`);
lines.push("", `## Catalogue notes`, "");
for (const [k, v] of Object.entries(review.page_notes)) lines.push(`- Page ${k}: ${v}`);
for (const [k, v] of Object.entries(review.notes)) lines.push(`- ${k}: ${v}`);
lines.push("", `## Units`, "", `| Unit | Page | Status | Suction | Discharge | Weight kg | L×W×H mm | Records (verified/total) |`, `|---|---|---|---|---|---|---|---|`);
for (const m of out) {
  const s = m.specifications;
  lines.push(`| ${m.model} | ${m.source.page} | ${m.status} | ${s.suction_connection} | ${s.discharge_connection} | ${s.weight_kg} | ${s.length_mm}×${s.width_mm}×${s.height_mm} | ${m.performance.filter((r) => r.status === "verified").length}/${m.performance.length} |`);
}
fs.writeFileSync(path.join(DIR, "VERIFICATION_REPORT.md"), lines.join("\n") + "\n");

console.log(`${out.length} units, ${recs.length} records, ${recs.filter((r) => r.status === "verified").length} verified, ${flags.length} flags`);
for (const f of flags) console.log(`FLAG ${f.model} p${f.page} amb=${f.ambient} sst=${f.sst} ${f.field}: ${f.reason}`);
