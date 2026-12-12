/*
 * One place for everything that depends on the Excel catalogues: file names,
 * sheet names, column headers, required inputs and known misprints.
 *
 * To replace a catalogue, overwrite its file in data/catalogue/ (or change
 * `file` here). No ratings are stored in this code: they are read from the
 * workbook at run time.
 */
const path = require("path");

const CATALOGUE_DIR = process.env.BLUECOLD_CATALOGUE_DIR || path.join(__dirname, "..", "data", "catalogue");

const DIMENSIONS = { length_mm: "Length (mm)", width_mm: "Width (mm)", height_mm: "Height (mm)" };
const DIMENSION_FILTERS = ["max_length_mm", "max_width_mm", "max_height_mm"];

/*
 * Known misprints. `printed` is the wrong value as it stands in the workbook:
 * the entry applies only while that value is still there, so correcting the
 * Excel cell releases the model without a code change.
 *   exclude: whole model (no ambient/SST) or one rating point (ambient + SST)
 *   notes:   shown with the model; it stays selectable
 */
const CATALOGUES = {
  air_cooled: {
    label: "Air Cooled Condensing Unit",
    file: "Air_Cooled_Condensing_Units_Combined.xlsx",
    sheet: "All Models",
    layout: "rated",
    columns: { model: "Unit Model No.", ambient: "Ambient Temperature", parameter: "Parameter", page: "Catalogue Slide", weight_kg: "Weight (kg)", ...DIMENSIONS },
    page_label: "slide",
    required: ["capacity_kw", "sst_c", "ambient_c"],
    metrics: ["capacity_kw"],
    filters: ["max_power_kw", "max_sdt_c"],
    exclude: [
      { model: "R135/4JE-22Y", printed: { sdt_c: 408 }, reason: "All ratings are shifted in the catalogue (the condensing SDT row shows 408, the unit weight)." },
      { model: "R270/S6F-30.2Y", printed: { sdt_c: 667 }, reason: "All ratings are shifted in the catalogue (the condensing SDT row shows 667, the unit weight)." },
      { model: "R124/S4G-12.2Y", ambient_c: 41, sst_c: -35, printed: { capacity_kw: 2.09 }, reason: "The printed capacity of 2.09 kW is a catalogue typo." },
      { model: "R334/6JE-25Y", ambient_c: 30, sst_c: -10, printed: { power_kw: 50.5 }, reason: "The printed power input of 50.50 kW is a catalogue typo." },
    ],
    notes: [],
  },
  water_cooled: {
    label: "Water Cooled Condensing Unit",
    file: "Water_Cooled_Condensing_Units_Combined.xlsx",
    sheet: "All Models",
    layout: "rated",
    columns: { model: "Unit Model No.", ambient: "Ambient Temperature", parameter: "Capacity", page: "Catalogue Page", weight_kg: "Weight (kg)", ...DIMENSIONS },
    page_label: "page",
    required: ["capacity_kw", "sst_c"],
    metrics: ["capacity_kw"],
    filters: ["max_power_kw"],
    exclude: [],
    notes: [{ model: "BWCI1053H/6HE-35Y", printed: { length_mm: 165 }, message: "Length is printed as 165 mm in the catalogue (likely 1650 mm)." }],
  },
  ammonia_evaporator: {
    label: "Ammonia Evaporator",
    file: "Ammonia_Evaporator_Technical_Data.xlsx",
    sheet: "Technical Data",
    layout: "single",
    columns: { model: "Model", capacity_kw: "DT18k to 8DegC", air_flow_m3h: "Air Flow (m3/hr)", air_throw_m: "Air Throw (m)", surface_area_m2: "Surface Area (m2)", power_kw: "Fan Nominal (kW)", page: "Catalogue Page", weight_kg: "Weight (kg)", ...DIMENSIONS },
    fan_power_per_motor: true, // the digit after the dot in the model number is the number of fans
    page_label: "page",
    required: ["capacity_kw"],
    metrics: ["capacity_kw"],
    filters: ["air_flow_m3h", "min_air_throw_m", "max_power_kw", ...DIMENSION_FILTERS],
    exclude: [],
    notes: [],
  },
  blast_freezer: {
    label: "Blast Freezer & Chiller",
    file: "Blast_Freezer_Technical_Data_Pages_4-12.xlsx",
    sheet: "Technical Data",
    layout: "single",
    columns: { model: "Model", capacity_kw: "DT18k to 8DegC", air_flow_m3h: "Air Flow (m3/hr)", air_throw_m: "Air Throw (m)", surface_area_m2: "Surface Area (m2)", power_kw: "Fan Nominal (kW per motor)", page: "Catalogue Page", weight_kg: "Weight (kg)", ...DIMENSIONS },
    ignore_columns: ["DT17k to 25degC"],
    fan_power_per_motor: true, // the digit after the dot in the model number is the number of fans
    page_label: "page",
    required: ["capacity_kw"],
    metrics: ["capacity_kw"],
    families: ["BFZ", "BFZV", "BHN"],
    filters: ["family", "air_flow_m3h", "min_air_throw_m", "max_power_kw", ...DIMENSION_FILTERS],
    exclude: [],
    notes: [{ model: "BFZ650H.4/550", printed: { air_flow_m3h: 4100 }, message: "Air flow is printed as 4100 m3/hr in the catalogue (likely 41000)." }],
  },
  evaporative_condenser: {
    label: "Evaporative Condenser",
    file: "Evaporative_Condenser_Technical_Details.xlsx",
    sheet: "Technical Details",
    layout: "single",
    columns: { model: "Model No.", capacity_kw: "Cooling Capacity (kW)", surface_area_m2: "Surface Area (m2)", weight_kg: "Dry Weight (kg)", ...DIMENSIONS },
    page_label: "page",
    required: ["capacity_kw"],
    metrics: ["capacity_kw"],
    filters: [],
    always_warn: "The required capacity is taken as the heat to be rejected (evaporator load plus compressor power), not the room cooling load.",
    exclude: [],
    notes: [],
  },
  freon_evaporator: {
    label: "Freon Evaporator",
    file: "Freon_Evaporator_Technical_Data.xlsx",
    sheet: "Technical Data",
    layout: "single",
    columns: { model: "Model", air_flow_m3h: "Air Flow (m3/hr)", air_throw_m: "Air Throw (m)", surface_area_m2: "Surface Area (m2)", power_w: "Electric Power (W)", defrost: "Electric Defrosting Total", page: "Catalogue Page", weight_kg: "Weight (kg)", ...DIMENSIONS },
    fan_power_per_motor: true,
    page_label: "page",
    required: ["air_flow_or_surface_area"],
    metrics: ["air_flow_m3h", "surface_area_m2"],
    filters: ["electric_defrost", "min_air_throw_m", "max_power_kw", ...DIMENSION_FILTERS],
    no_capacity: "The Freon evaporator catalogue has no cooling capacity data, so a model cannot be selected from a kW value. Please give the required air flow (m3/hr) and/or surface area (m2).",
    exclude: [],
    notes: [],
  },
};

/*
 * Rating points that contradict their neighbours (for example more capacity at
 * a higher ambient) but are not in an `exclude` list above.
 *   "warn":    selectable, with a warning to confirm the value
 *   "exclude": never selected
 */
const SUSPECT_POINTS = "warn";

module.exports = { CATALOGUES, CATALOGUE_DIR, SUSPECT_POINTS };
