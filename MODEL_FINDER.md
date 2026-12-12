# BLUECOLD Model Finder

An engineering selection tool at **`/model-finder/`**, plus a site-wide **Ask for a model** chat (`model-chat/chat.js`). The user names a product and a requirement, as form values or in plain language, and gets the smallest BLUECOLD model that meets it, with full specifications and the next two models.

The Excel files in `data/catalogue/` are the only source of truth. They are read at run time: save a changed file and the next answer uses it. AI (optional) only reads free text and phrases explanations. It never selects a model or supplies a number.

## Catalogues

| Id | File | Required input | Optional filters |
|---|---|---|---|
| `air_cooled` | `Air_Cooled_Condensing_Units_Combined.xlsx` | `capacity_kw`, `sst_c`, `ambient_c` | power, SDT |
| `water_cooled` | `Water_Cooled_Condensing_Units_Combined.xlsx` | `capacity_kw`, `sst_c` (rated at 41 °C) | power |
| `ammonia_evaporator` | `Ammonia_Evaporator_Technical_Data.xlsx` | `capacity_kw` | power, size, air throw, air flow |
| `blast_freezer` | `Blast_Freezer_Technical_Data_Pages_4-12.xlsx` | `capacity_kw` | `family` (BFZ, BFZV, BHN), power, size, air throw, air flow |
| `evaporative_condenser` | `Evaporative_Condenser_Technical_Details.xlsx` | `capacity_kw` (heat rejection) | |
| `freon_evaporator` | `Freon_Evaporator_Technical_Data.xlsx` | `air_flow_m3h` and/or `surface_area_m2` (no kW data) | `electric_defrost`, power, size, air throw |

Size filters are `max_length_mm`, `max_width_mm`, `max_height_mm`; air throw is `min_air_throw_m`.

The power limit is `max_power_kw` and the condensing temperature limit is `max_sdt_c`. Both are checked at the operating conditions, not against a model's highest rating. For evaporators and blast freezers the power is the total of all fans. Only the air cooled catalogue gives SDT; evaporative condensers have no power data, and most blast freezers have none either, so a power limit rejects those blast freezers.

**To replace a file**, overwrite it under the same name, or change `file` in `lib/catalogue-config.js`. That file also holds sheet names, column headers and known misprints. `BLUECOLD_CATALOGUE_DIR` points the tool at another folder.

## Usage

In code:

```js
const { select } = require("./lib/selection-engine");
const r = await select("air_cooled", { capacity_kw: 6, sst_c: 2, ambient_c: 30 });
r.status;                  // "recommended" | "no_match" | "needs_input" | "invalid_input"
r.recommended.model;       // "R44/2FES-3Y"
r.recommended.ratings;     // value, requirement, margin and margin % at the operating point
r.recommended.performance; // power input, SDT, COP, conditions used
r.recommended.specifications;
r.alternatives;            // the next two models
r.warnings;                // interpolated, ambient rounded up, catalogue misprints...
```

In the chat or the "Describe your requirement" box:

- "Air cooled condensing unit, 6 kW at -10 SST and 38 ambient"
- "Ammonia evaporator, 50 kW, max length 3 m"
- "Freon evaporator, 10,000 m3/hr with electric defrost"
- "Air cooled, 6 kW at -10 SST and 38 ambient, power input below 4 kW, max SDT 50"
- "specs of 871H.2", or "is R63/2CES-3Y enough?"

Both have a **catalogue list**. Left on "Detect", the product is read from the text. If a catalogue is chosen, only that one is searched, so "50 kW" is enough; if the message clearly names another product, the choice still wins and the reply says so.

The chat remembers earlier values ("make it 8 kW") and asks when the product or a required value is missing. A message that gives an ambient but no product is read as air cooled, the only catalogue rated by ambient; the reply says so.

## Privacy

- The chat is held in page memory only. Refreshing, closing the tab or reopening the site deletes it. Following a link within the site carries it to the next page of the same tab, which deletes the stored copy as soon as it has read it.
- Requests are never written into the page address, so they don't reach browser history or the site's Google Analytics page views.
- The server handles each request on its own. It stores no questions or answers and doesn't log them. For rate limiting it keeps IP addresses and request times in memory only.
- With `ANTHROPIC_API_KEY` set, the text of each message and the selection result are sent to Anthropic's API.

## Selection rules (`lib/selection-engine.js`)

1. Look up each model's rated value at the operating conditions. Capacity, power and SDT come from the same rating point.
2. Keep the models at or above the requirement that pass the filters. A filter on a value the catalogue doesn't give rejects the model.
3. Pick the smallest. Ties: lower power input, then lower weight. Fan power is printed per fan, so the total (fans × kW) is compared. When both air flow and surface area are required, the model with the least combined oversizing wins.
4. **Ambient** between rating points uses the next higher one, with a warning. Above 41 °C nothing is selected.
5. **SST** between two columns is interpolated and flagged, only for models rated in both neighbouring columns. Nothing is extrapolated. No air cooled model is rated in the -2 °C column, so SSTs between 0 and -3 °C give no match and suggest -3 °C.
6. If nothing is big enough, the answer says so and shows the largest model at those conditions.

### Catalogue errors

- **Excluded** (`exclude` in the config): `R135/4JE-22Y` and `R270/S6F-30.2Y` completely; `R124/S4G-12.2Y` at 41/-35 °C and `R334/6JE-25Y` at 30/-10 °C. An entry applies only while the wrong value is still in the Excel file.
- **Suspect, selectable with a warning:** ratings that contradict their neighbours, such as more capacity at a higher ambient. They are detected at run time. Set `SUSPECT_POINTS` to `"exclude"` to leave them out.
- `R104/S4T-5.2Y` is two different units, both on slide 11. They are told apart by weight and length (277 kg / 1250 mm and 565 kg / 2500 mm).
- A weight or dimension of 0 is treated as not given.

## How it works

| Part | File |
|---|---|
| File names, columns, inputs, misprints | `lib/catalogue-config.js` |
| Excel → common long-format table | `lib/catalogue-loader.js` |
| `select(catalogue, params)` | `lib/selection-engine.js` |
| Free text → product and values | `lib/nl-parser.js` |
| Explanation text | `lib/explainer.js` |

| Endpoint | Body | Returns |
|---|---|---|
| `POST /api/select` | `{catalogue, ...inputs}` | `result`, `explanation` |
| `POST /api/assistant` | `{text, catalogue?, context?}` | `parse` and, when complete, `result` and `explanation` |
| `GET /api/catalogue` | none | inputs, filters and rating conditions per catalogue |

The earlier PDF extraction (`tools/`, `r404a-*.json`, `VERIFICATION_REPORT.md`) is kept for reference only; the tool no longer reads it.

## AI configuration (optional)

Without a key, everything works: the form, rule-based reading of free text, deterministic selection and template explanations.

To enable AI reading and explanations, set `ANTHROPIC_API_KEY`:
- **Locally:** put it in `.env` (see `.env.example`).
- **On Vercel:** add it as a project environment variable.

The key is used only by the serverless functions. It is never sent to the browser.

- **Model:** `claude-opus-5-5` by default. Change it with `ANTHROPIC_MODEL`.
- **Fallback:** requests opt into server-side refusal fallback (`fallbacks: "default"`), so a declined request is retried on a fallback model.
- **AI parse guard:** every number the AI extracts must appear in the user's text and agree with the rule parser. Otherwise the user is asked to confirm it.
- **AI explanation guard:** every model number and figure must exist in the selection result. Otherwise the template explanation is used.
- **Rate limit:** about 20–30 requests per minute per IP, per server instance.

## Run and test locally

```bash
npm install
npm start          # http://localhost:3002/model-finder/
npm test           # includes a brute-force check of every catalogue against its raw sheet
```

## Deploy on Vercel

1. Commit the `.xlsx` files in `data/catalogue/`; the functions read them at run time.
2. Push the repository to GitHub and import it in Vercel. If it is already connected, just push.
3. Use framework preset **Other**, with no build command and no output directory. Vercel serves the static site and turns `api/*.js` into Node serverless functions (`vercel.json` sets a 30 s limit and bundles the Excel files).
4. Optional: add `ANTHROPIC_API_KEY` under **Settings → Environment Variables** for Production and Preview, then redeploy.
5. Check `https://<your-domain>/api/catalogue` (`"ok": true`, and `ai_enabled` as expected), then open `/model-finder/`.
