# BLUECOLD Model Finder

An engineering selection tool at **`/model-finder/`**. A user enters a required cooling capacity, an evaporating temperature (SST) and an ambient temperature, as form values or in plain language. The tool returns the smallest BLUECOLD air-cooled condensing unit whose **verified catalogue capacity at exactly those conditions** meets the requirement, with its full specifications.

The structured catalogue dataset is the only source of truth. AI is used only to read free-text requirements and to phrase explanations. It never selects a unit or supplies a number.

## Site-wide chat ("Ask for a model")

Every page has an **Ask for a model** button (`model-chat/chat.js`). It opens a chat where visitors type their requirement in their own words and get the most suitable model back, with capacity, margin, power input, SDT, connections, weight and size.

- **Remembers values across messages:** "I need 6 kW" → "SST -10" → "38" gives a recommendation. "make it 8 kW" or "what about 41 ambient" changes one value.
- **Answers questions about a model:** "Is R63/2CES-3Y enough?" or "specs of R43/2GES-2Y".
- **Asks instead of guessing:** for an unlabelled number that could be more than one value, or a missing value.
- **Never locks the text box**, and uses the same API and selection engine as the Model Finder page.

## How it works

```
browser (model-finder/)          serverless API (api/)                 library (lib/)
─────────────────────────        ────────────────────────────          ──────────────────────────────
"6 kW at -10 SST, 38 amb"  ──▶  POST /api/assistant ──▶ nl-parser.js   AI (optional) + regex cross-check
                                                     ──▶ selection-engine.js  deterministic selection
                                                     ──▶ explainer.js  template or grounded AI text
form values                ──▶  POST /api/select    ──▶ (same engine + explainer)
                                 GET  /api/catalogue    rating conditions for the form
```

### Selection rules (`lib/selection-engine.js`)

1. Validate the input: numbers, plausible ranges, SST below ambient, known refrigerant.
2. The SST and ambient must both be **catalogue rating points**. Otherwise the result is "no match", with the nearest conservative condition suggested. Nothing is ever substituted silently.
3. For each unit, take the one record at exactly refrigerant + ambient + SST. Capacity, power input and SDT always come from that same record.
4. Reject a unit when:
   - it has no data at that condition (`condition_not_rated`),
   - its data is flagged for review (`needs_review`), or
   - its capacity is below the requirement (`insufficient_capacity`).
5. Sort the qualifying units by capacity, then power input, then weight, then footprint. The first one is recommended; the rest are alternatives.
6. Optional **interpolated estimate** (only for an SST between two catalogue columns, at a catalogue ambient). It is labelled as an estimate and is never returned as the recommendation.

### API

| Endpoint | Body | Returns |
|---|---|---|
| `POST /api/select` | `{capacity_kw, sst_c, ambient_c, refrigerant?, include_estimates?, ai_explanation?}` | `result` (input, status, recommended, alternatives, rejected with reasons, no_match_reasons, exact_catalogue_match, estimates) + `explanation` |
| `POST /api/assistant` | `{text, context?}` | `parse` (extracted values, missing fields, clarification) and, when complete, `result` + `explanation` |
| `GET /api/catalogue` | none | rating conditions, counts, whether AI is enabled |

## Catalogue data

| File | What |
|---|---|
| `data/catalogue/r404a-single-stage.json` | Runtime dataset: 60 units, 1,357 performance records |
| `data/catalogue/VERIFICATION_REPORT.md` | Extraction method, every flagged entry, per-unit summary |
| `data/catalogue/manual-review.json` | Human decisions on catalogue errors |
| `data/catalogue/r404a-extracted.json` | Raw extraction (intermediate) |

Pages 6–13 of *Air Cooled Condensing Unit Technical.pdf* have a real text layer, so values are read exactly as printed, with no OCR. Each value is placed in its SST column twice, independently:

- by the nearest column header (`tools/extract_catalogue.py`), and
- by the table's drawn cell borders (`tools/verify_extraction.py`).

Both methods agree on all 4,071 values.

Engineering sanity checks then flag implausible catalogue entries. Each check is a condition the data should satisfy:
- Capacity falls as SST falls.
- Capacity does not rise with ambient.
- Power input has no jumps.
- SDT is above ambient.
- The capacity/power ratio is plausible.
- Model numbers are unique.

**82 records (4 whole units) are held back** and are never recommended until confirmed with BLUECOLD. Examples: R135/4JE-22Y and R270/S6F-30.2Y have shifted rows in the PDF (their SDT row repeats the unit weight), and R104/S4T-5.2Y is printed for two different units. See the report for the full list.

To rebuild after a catalogue change:

```bash
pip install pymupdf
python tools/extract_catalogue.py "path/to/Air Cooled Condensing Unit Technical.pdf"
python tools/verify_extraction.py "path/to/Air Cooled Condensing Unit Technical.pdf"
npm run build:data
npm test
```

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
npm test           # 27 tests, including an exhaustive check against a brute-force oracle
```

## Deploy on Vercel

1. Push the repository to GitHub and import it in Vercel. If it is already connected, just push.
2. Use framework preset **Other**, with no build command and no output directory. Vercel serves the static site and turns `api/*.js` into Node serverless functions (`vercel.json` sets a 30 s limit).
3. Optional: add `ANTHROPIC_API_KEY` under **Settings → Environment Variables** for Production and Preview, then redeploy.
4. Check `https://<your-domain>/api/catalogue` (`"ok": true`, and `ai_enabled` as expected), then open `/model-finder/`.
