# Catalogue extraction & verification report

Source: **Air Cooled Condensing Unit Technical.pdf**, pages 6–13.

- Unit blocks extracted: **60** (59 distinct printed model numbers)
- Performance records (model × ambient × SST): **1357**
- Verified records usable for selection: **1275**
- Records held back for manual review: **82**
- Ambient temperatures: 30, 38, 41 °C
- SST values with data: 2, 0, -3, -5, -10, -12, -15, -20, -24, -25, -27, -28, -30, -33, -35, -40, -45 °C
- SST columns printed but empty for every unit: -2 °C

## How the data was verified

1. Values are read from the PDF's text layer (exact digits as printed — no OCR guessing).
2. Each value is placed in its SST column by the nearest header (tools/extract_catalogue.py).
3. Independently, each value is placed by the drawn cell borders of the table (tools/verify_extraction.py). Both methods must agree for every value.
4. Engineering sanity checks (tools/build_dataset.js): capacity must fall as SST falls, SDT must be above ambient and ≤ 70 °C, capacity/power ratio must be plausible, model numbers must be unique.
5. Flagged entries were inspected visually against the rendered PDF pages; decisions are recorded in data/catalogue/manual-review.json.

## Items needing manual verification

These are kept in the dataset exactly as printed but are **never used for a recommendation** until someone confirms them against the manufacturer's source data.

| Unit | Page | Ambient | SST | Field | Reason |
|---|---|---|---|---|---|
| R43/2FES-2Y | 6 | 41 | -3 | cooling_capacity_kw | capacity at 41 °C ambient (5.07 kW) exceeds the 38 °C ambient value (4.5 kW) by more than 5% |
| R44/2EES-2Y | 6 | 38 | -3 | cooling_capacity_kw | capacity at 38 °C ambient (6.69 kW) exceeds the 30 °C ambient value (6.19 kW) by more than 5% |
| R44/2EES-2Y | 6 | 41 | -5 | cooling_capacity_kw | capacity at 41 °C ambient (5.82 kW) exceeds the 38 °C ambient value (5.1 kW) by more than 5% |
| R64/4EES-4Y | 7 | 38 | -3 | cooling_capacity_kw | capacity at 38 °C ambient (13.67 kW) exceeds the 30 °C ambient value (12.63 kW) by more than 5% |
| R85/4CES-6Y | 8 | 38 | -3 | cooling_capacity_kw | capacity at 38 °C ambient (19.54 kW) exceeds the 30 °C ambient value (18.37 kW) by more than 5% |
| R104/4DES-7Y | 8 | 41 | -25 | cooling_capacity_kw | capacity rises from 5.17 kW at -24 °C to 5.87 kW at the lower SST -25 °C |
| R104/4DES-7Y | 8 | 41 | -24 | cooling_capacity_kw | capacity rises from 5.17 kW at -24 °C to 5.87 kW at the lower SST -25 °C |
| R134/4JE-15Y | 9 | 41 | -24 | power_input_kw | power input jumps from 13.54 kW at -15 °C to 19.09 kW at the lower SST -24 °C |
| R135/4NES-20Y | 9 | 41 | -10 | cooling_capacity_kw | capacity at 41 °C ambient (25.95 kW) exceeds the 38 °C ambient value (24.4 kW) by more than 5% |
| R135/4JE-22Y | 9 | 30 | 2 | condensing_sdt_c | condensing SDT 408 °C is not plausible at 30 °C ambient |
| R135/4JE-22Y | 9 | 30 | 0 | condensing_sdt_c | condensing SDT 408 °C is not plausible at 30 °C ambient |
| R135/4JE-22Y | 9 | 30 | -3 | condensing_sdt_c | condensing SDT 408 °C is not plausible at 30 °C ambient |
| R135/4JE-22Y | 9 | 30 | -5 | condensing_sdt_c | condensing SDT 408 °C is not plausible at 30 °C ambient |
| R135/4JE-22Y | 9 | 30 | -10 | condensing_sdt_c | condensing SDT 408 °C is not plausible at 30 °C ambient |
| R135/4JE-22Y | 9 | 30 | -25 | condensing_sdt_c | condensing SDT 408 °C is not plausible at 30 °C ambient |
| R135/4JE-22Y | 9 | 30 | -25 | power_input_kw | capacity/power ratio 0.26 is outside the plausible range |
| R135/4JE-22Y | 9 | 30 | -30 | condensing_sdt_c | condensing SDT 408 °C is not plausible at 30 °C ambient |
| R135/4JE-22Y | 9 | 30 | -30 | power_input_kw | capacity/power ratio 0.24 is outside the plausible range |
| R135/4JE-22Y | 9 | 30 | -35 | condensing_sdt_c | condensing SDT 408 °C is not plausible at 30 °C ambient |
| R135/4JE-22Y | 9 | 30 | -35 | power_input_kw | capacity/power ratio 0.21 is outside the plausible range |
| R135/4JE-22Y | 9 | 38 | 2 | condensing_sdt_c | condensing SDT 408 °C is not plausible at 38 °C ambient |
| R135/4JE-22Y | 9 | 38 | 2 | cooling_capacity_kw | capacity at 38 °C ambient (19.13 kW) exceeds the 30 °C ambient value (18.11 kW) by more than 5% |
| R135/4JE-22Y | 9 | 38 | 0 | condensing_sdt_c | condensing SDT 408 °C is not plausible at 38 °C ambient |
| R135/4JE-22Y | 9 | 38 | 0 | cooling_capacity_kw | capacity at 38 °C ambient (18.4 kW) exceeds the 30 °C ambient value (17.42 kW) by more than 5% |
| R135/4JE-22Y | 9 | 38 | -3 | condensing_sdt_c | condensing SDT 408 °C is not plausible at 38 °C ambient |
| R135/4JE-22Y | 9 | 38 | -3 | cooling_capacity_kw | capacity at 38 °C ambient (17.31 kW) exceeds the 30 °C ambient value (16.43 kW) by more than 5% |
| R135/4JE-22Y | 9 | 38 | -5 | condensing_sdt_c | condensing SDT 408 °C is not plausible at 38 °C ambient |
| R135/4JE-22Y | 9 | 38 | -5 | cooling_capacity_kw | capacity at 38 °C ambient (16.61 kW) exceeds the 30 °C ambient value (15.78 kW) by more than 5% |
| R135/4JE-22Y | 9 | 38 | -10 | condensing_sdt_c | condensing SDT 408 °C is not plausible at 38 °C ambient |
| R135/4JE-22Y | 9 | 38 | -10 | power_input_kw | capacity/power ratio 0.29 is outside the plausible range |
| R135/4JE-22Y | 9 | 38 | -24 | condensing_sdt_c | condensing SDT 408 °C is not plausible at 38 °C ambient |
| R135/4JE-22Y | 9 | 38 | -24 | power_input_kw | capacity/power ratio 0.23 is outside the plausible range |
| R135/4JE-22Y | 9 | 38 | -25 | condensing_sdt_c | condensing SDT 408 °C is not plausible at 38 °C ambient |
| R135/4JE-22Y | 9 | 38 | -25 | power_input_kw | capacity/power ratio 0.23 is outside the plausible range |
| R135/4JE-22Y | 9 | 38 | -27 | condensing_sdt_c | condensing SDT 408 °C is not plausible at 38 °C ambient |
| R135/4JE-22Y | 9 | 38 | -27 | power_input_kw | capacity/power ratio 0.22 is outside the plausible range |
| R135/4JE-22Y | 9 | 38 | -30 | condensing_sdt_c | condensing SDT 408 °C is not plausible at 38 °C ambient |
| R135/4JE-22Y | 9 | 38 | -30 | power_input_kw | capacity/power ratio 0.20 is outside the plausible range |
| R135/4JE-22Y | 9 | 38 | -33 | condensing_sdt_c | condensing SDT 408 °C is not plausible at 38 °C ambient |
| R135/4JE-22Y | 9 | 38 | -33 | power_input_kw | capacity/power ratio 0.19 is outside the plausible range |
| R135/4JE-22Y | 9 | 38 | -35 | condensing_sdt_c | condensing SDT 408 °C is not plausible at 38 °C ambient |
| R135/4JE-22Y | 9 | 38 | -35 | power_input_kw | capacity/power ratio 0.18 is outside the plausible range |
| R135/4JE-22Y | 9 | 41 | 2 | condensing_sdt_c | condensing SDT 408 °C is not plausible at 41 °C ambient |
| R135/4JE-22Y | 9 | 41 | 0 | condensing_sdt_c | condensing SDT 408 °C is not plausible at 41 °C ambient |
| R135/4JE-22Y | 9 | 41 | -3 | condensing_sdt_c | condensing SDT 408 °C is not plausible at 41 °C ambient |
| R135/4JE-22Y | 9 | 41 | -5 | condensing_sdt_c | condensing SDT 408 °C is not plausible at 41 °C ambient |
| R135/4JE-22Y | 9 | 41 | -10 | condensing_sdt_c | condensing SDT 408 °C is not plausible at 41 °C ambient |
| R135/4JE-22Y | 9 | 41 | -10 | power_input_kw | capacity/power ratio 0.28 is outside the plausible range |
| R135/4JE-22Y | 9 | 41 | -12 | condensing_sdt_c | condensing SDT 408 °C is not plausible at 41 °C ambient |
| R135/4JE-22Y | 9 | 41 | -12 | power_input_kw | capacity/power ratio 0.29 is outside the plausible range |
| R135/4JE-22Y | 9 | 41 | -15 | condensing_sdt_c | condensing SDT 408 °C is not plausible at 41 °C ambient |
| R135/4JE-22Y | 9 | 41 | -15 | power_input_kw | capacity/power ratio 0.27 is outside the plausible range |
| R135/4JE-22Y | 9 | 41 | -24 | condensing_sdt_c | condensing SDT 408 °C is not plausible at 41 °C ambient |
| R135/4JE-22Y | 9 | 41 | -24 | power_input_kw | capacity/power ratio 0.22 is outside the plausible range |
| R135/4JE-22Y | 9 | 41 | -25 | condensing_sdt_c | condensing SDT 408 °C is not plausible at 41 °C ambient |
| R135/4JE-22Y | 9 | 41 | -25 | power_input_kw | capacity/power ratio 0.21 is outside the plausible range |
| R135/4JE-22Y | 9 | 41 | -27 | condensing_sdt_c | condensing SDT 408 °C is not plausible at 41 °C ambient |
| R135/4JE-22Y | 9 | 41 | -27 | power_input_kw | capacity/power ratio 0.20 is outside the plausible range |
| R135/4JE-22Y | 9 | 41 | -28 | condensing_sdt_c | condensing SDT 408 °C is not plausible at 41 °C ambient |
| R135/4JE-22Y | 9 | 41 | -28 | power_input_kw | capacity/power ratio 0.20 is outside the plausible range |
| R135/4JE-22Y | 9 | 41 | -30 | condensing_sdt_c | condensing SDT 408 °C is not plausible at 41 °C ambient |
| R135/4JE-22Y | 9 | 41 | -30 | power_input_kw | capacity/power ratio 0.19 is outside the plausible range |
| R135/4JE-22Y | 9 | 41 | -33 | condensing_sdt_c | condensing SDT 408 °C is not plausible at 41 °C ambient |
| R135/4JE-22Y | 9 | 41 | -33 | power_input_kw | capacity/power ratio 0.17 is outside the plausible range |
| R135/4JE-22Y | 9 | 41 | -35 | condensing_sdt_c | condensing SDT 408 °C is not plausible at 41 °C ambient |
| R135/4JE-22Y | 9 | 41 | -35 | power_input_kw | capacity/power ratio 0.16 is outside the plausible range |
| R334/6JE-25Y | 10 | 30 | -10 | power_input_kw | power input jumps from 25.1 kW at -5 °C to 50.5 kW at the lower SST -10 °C |
| R335/6HE-28Y | 10 | 41 | -10 | cooling_capacity_kw | capacity at 41 °C ambient (46.4 kW) exceeds the 38 °C ambient value (41.72 kW) by more than 5% |
| R124/S4G-12.2Y | 11 | 41 | -35 | power_input_kw | capacity/power ratio 0.19 is outside the plausible range |
| R124/S4G-12.2Y | 11 | 41 | -35 | cooling_capacity_kw | capacity 2.09 kW is lower than the next colder SST (9.98 kW at -40 °C) |
| R124/S4G-12.2Y | 11 | 41 | -40 | cooling_capacity_kw | capacity rises from 2.09 kW at -35 °C to 9.98 kW at the lower SST -40 °C |
| R124/S4G-12.2Y | 11 | 41 | -35 | cooling_capacity_kw | capacity rises from 2.09 kW at -35 °C to 9.98 kW at the lower SST -40 °C |
| R270/S6F-30.2Y | 11 | 30 | -30 | condensing_sdt_c | condensing SDT 667 °C is not plausible at 30 °C ambient |
| R270/S6F-30.2Y | 11 | 30 | -35 | condensing_sdt_c | condensing SDT 667 °C is not plausible at 30 °C ambient |
| R270/S6F-30.2Y | 11 | 30 | -40 | condensing_sdt_c | condensing SDT 667 °C is not plausible at 30 °C ambient |
| R270/S6F-30.2Y | 11 | 30 | -45 | condensing_sdt_c | condensing SDT 667 °C is not plausible at 30 °C ambient |
| R270/S6F-30.2Y | 11 | 38 | -30 | condensing_sdt_c | condensing SDT 667 °C is not plausible at 38 °C ambient |
| R270/S6F-30.2Y | 11 | 38 | -30 | cooling_capacity_kw | capacity at 38 °C ambient (27.2 kW) exceeds the 30 °C ambient value (25.1 kW) by more than 5% |
| R270/S6F-30.2Y | 11 | 38 | -35 | condensing_sdt_c | condensing SDT 667 °C is not plausible at 38 °C ambient |
| R270/S6F-30.2Y | 11 | 38 | -35 | cooling_capacity_kw | capacity at 38 °C ambient (24.6 kW) exceeds the 30 °C ambient value (22.7 kW) by more than 5% |
| R270/S6F-30.2Y | 11 | 38 | -40 | condensing_sdt_c | condensing SDT 667 °C is not plausible at 38 °C ambient |
| R270/S6F-30.2Y | 11 | 38 | -40 | cooling_capacity_kw | capacity at 38 °C ambient (22 kW) exceeds the 30 °C ambient value (20.4 kW) by more than 5% |
| R270/S6F-30.2Y | 11 | 38 | -45 | condensing_sdt_c | condensing SDT 667 °C is not plausible at 38 °C ambient |
| R270/S6F-30.2Y | 11 | 38 | -45 | cooling_capacity_kw | capacity at 38 °C ambient (19.66 kW) exceeds the 30 °C ambient value (18.19 kW) by more than 5% |
| R270/S6F-30.2Y | 11 | 41 | -30 | condensing_sdt_c | condensing SDT 667 °C is not plausible at 41 °C ambient |
| R270/S6F-30.2Y | 11 | 41 | -35 | condensing_sdt_c | condensing SDT 667 °C is not plausible at 41 °C ambient |
| R270/S6F-30.2Y | 11 | 41 | -40 | condensing_sdt_c | condensing SDT 667 °C is not plausible at 41 °C ambient |
| R270/S6F-30.2Y | 11 | 41 | -45 | condensing_sdt_c | condensing SDT 667 °C is not plausible at 41 °C ambient |
| R104/S4T-5.2Y | 11 | all | all | model | model number "R104/S4T-5.2Y" is printed for 2 different units in the catalogue |
| R104/S4T-5.2Y | 11 | all | all | model | model number "R104/S4T-5.2Y" is printed for 2 different units in the catalogue |
| R135/4JE-22Y | 9 | all | all | power_input_kw / condensing_sdt_c | Rows appear shifted in the catalogue: the Power Input row holds values of 42.7-54.2 that look like condensing temperatures, and the Condensing SDT row repeats 408 (the unit's weight in kg). Power input for this unit is effectively missing. *(manual)* |
| R270/S6F-30.2Y | 11 | all | all | power_input_kw / condensing_sdt_c | Rows appear shifted in the catalogue: the Condensing SDT row repeats 667 (the unit's weight in kg), the Power Input row holds 36.9-52.1 (condensing-temperature-like values), and capacity rises with ambient temperature. *(manual)* |
| R104/S4T-5.2Y | 11 | all | all | model | Second unit printed with model number R104/S4T-5.2Y, but with about 4x the capacity of the first, 565 kg and 2500 mm length. The model number for this unit is probably misprinted. *(manual)* |

## Catalogue notes

- Page 11: Page 11 lists SST -30 to -45 °C only. Its compressor codes (S4T-5.2Y, S4N-8.2Y, S4G-12.2Y, S6J-16.2Y, S6H-20.2Y, S6F-30.2Y) follow Bitzer two-stage compressor naming although the page heading says single stage; confirm with BLUECOLD.
- Page 12: Pages 12-13 give data at 30 °C and 41 °C ambient only, with Condensing SDT printed as fixed 40 / 50 °C rating points. The compressor codes (ZF..KQE) follow Copeland scroll naming although the page heading says Bitzer; confirm with BLUECOLD.
- Page 13: Pages 12-13 give data at 30 °C and 41 °C ambient only, with Condensing SDT printed as fixed 40 / 50 °C rating points. The compressor codes (ZF..KQE / ZFI..KQE) follow Copeland scroll naming although the page heading says Bitzer; confirm with BLUECOLD.
- R404/6HE-35Y: Model number is printed as "R404/6HE -35Y" (with a space) in the catalogue.
- R135/ZFI68KQE: Suction connection printed as 52mm (2 1/8"); elsewhere in the catalogue 2 1/8" is listed as 54mm.

## Units

| Unit | Page | Status | Suction | Discharge | Weight kg | L×W×H mm | Records (verified/total) |
|---|---|---|---|---|---|---|---|
| R43/2GES-2Y | 6 | verified | 16mm (5/8") | 10mm (3/8") | 97 | 850×700×600 | 33/33 |
| R43/2FES-2Y | 6 | verified | 16mm (5/8") | 10mm (3/8") | 97 | 850×700×600 | 26/27 |
| R44/2EES-2Y | 6 | verified | 16mm (5/8") | 10mm (3/8") | 117 | 850×700×600 | 25/27 |
| R62/2DES-2Y | 6 | verified | 22mm (7/8") | 10mm (3/8") | 152 | 1050×760×750 | 27/27 |
| R44/2FES-3Y | 6 | verified | 16mm (5/8") | 10mm (3/8") | 97 | 850×700×600 | 33/33 |
| R64/2EES-3Y | 6 | verified | 22mm (7/8") | 10mm (3/8") | 156 | 850×700×600 | 33/33 |
| R64/2DES-3Y | 6 | verified | 22mm (7/8") | 10mm (3/8") | 156 | 1050×760×750 | 33/33 |
| R63/2CES-3Y | 7 | verified | 22mm (7/8") | 10mm (3/8") | 154 | 1050×760×750 | 28/28 |
| R64/4FES-3Y | 7 | verified | 22mm (7/8") | 10mm (3/8") | 168 | 1050×760×750 | 27/27 |
| R83/2CES-4Y | 7 | verified | 22mm (7/8") | 10mm (3/8") | 163 | 1050×760×880 | 33/33 |
| R64/4EES-4Y | 7 | verified | 22mm (7/8") | 10mm (3/8") | 170 | 1050×760×750 | 26/27 |
| R85/4FES-5Y | 7 | verified | 22mm (7/8") | 10mm (3/8") | 182 | 1050×760×880 | 33/33 |
| R85/4DES-5Y | 7 | verified | 28mm (1 1/8") | 12mm (1/2") | 183 | 1050×760×880 | 27/27 |
| R85/4EES-6Y | 7 | verified | 28mm (1 1/8") | 12mm (1/2") | 181 | 1050×760×880 | 33/33 |
| R85/4CES-6Y | 8 | verified | 28mm (1 1/8") | 12mm (1/2") | 212 | 1050×760×880 | 26/27 |
| R104/4DES-7Y | 8 | verified | 28mm (1 1/8") | 12mm (1/2") | 233 | 1200×900×825 | 31/33 |
| R114/4CES-9Y | 8 | verified | 28mm (1 1/8") | 12mm (1/2") | 243 | 1500×900×850 | 33/33 |
| R104/4TES-9Y | 8 | verified | 35mm (1 3/8") | 16mm (5/8") | 273 | 1200×900×825 | 27/27 |
| R114/4TES-12Y | 8 | verified | 35mm (1 3/8") | 16mm (5/8") | 297 | 1500×900×850 | 33/33 |
| R114/4PES-12Y | 8 | verified | 35mm (1 3/8") | 16mm (5/8") | 295 | 1500×900×850 | 27/27 |
| R124/4NES-14Y | 8 | verified | 35mm (1 3/8") | 16mm (5/8") | 338 | 1650×1000×1050 | 27/27 |
| R124/4PES-15Y | 9 | verified | 28mm (1 1/8") | 12mm (1/2") | 181 | 1050×760×880 | 33/33 |
| R134/4JE-15Y | 9 | verified | 42mm (1 5/8") | 16mm (5/8") | 396 | 1650×1000×1050 | 26/27 |
| R135/4HE-18Y | 9 | verified | 42mm (1 5/8") | 16mm (5/8") | 400 | 1650×1000×1050 | 27/27 |
| R135/4NES-20Y | 9 | verified | 42mm (1 5/8") | 16mm (5/8") | 367 | 1650×1000×1050 | 32/33 |
| R135/4JE-22Y | 9 | needs_review | 42mm (1 5/8") | 16mm (5/8") | 408 | 1650×1000×1050 | 0/33 |
| R135/4GE-23Y | 9 | verified | 54mm (2 1/8") | 22mm (7/8") | 410 | 1650×1000×1050 | 27/27 |
| R335/4HE-25Y | 9 | verified | 54mm (2 1/8") | 22mm (7/8") | 527 | 2500×1100×1010 | 32/32 |
| R334/6JE-25Y | 10 | verified | 54mm (2 1/8") | 22mm (7/8") | 538 | 2500×1100×1010 | 25/26 |
| R335/6HE-28Y | 10 | verified | 54mm (2 1/8") | 22mm (7/8") | 550 | 2500×1100×1010 | 24/25 |
| R335/4FE-28Y | 10 | verified | 54mm (2 1/8") | 22mm (7/8") | 532 | 2500×1100×1010 | 29/29 |
| R274/4GE-30Y | 10 | verified | 54mm (2 1/8") | 22mm (7/8") | 636 | 1650×1050×1950 | 33/33 |
| R270/6GE-34Y | 10 | verified | 54mm (2 1/8") | 22mm (7/8") | 660 | 1650×1050×1950 | 29/29 |
| R404/6HE-35Y | 10 | verified | 54mm (2 1/8") | 22mm (7/8") | 817 | 2500×1050×1950 | 33/33 |
| R104/S4T-5.2Y | 11 | needs_review | 28mm (1 1/8") | 16mm (5/8") | 277 | 1250×900×880 | 0/12 |
| R104/S4T-5.2Y | 11 | needs_review | 42mm (1 5/8") | 22mm (7/8") | 565 | 2500×1100×1010 | 0/12 |
| R114/S4N-8.2Y | 11 | verified | 28mm (1 1/8") | 16mm (5/8") | 308 | 1500×900×850 | 12/12 |
| R124/S4G-12.2Y | 11 | verified | 35mm (1 3/8") | 16mm (5/8") | 383 | 1650×1000×1050 | 10/12 |
| R135/S6J-16.2Y | 11 | verified | 42mm (1 5/8") | 22mm (7/8") | 435 | 1650×1000×1050 | 12/12 |
| R334/S6H-20.2Y | 11 | verified | 42mm (1 5/8") | 22mm (7/8") | 551 | 2500×1100×1010 | 12/12 |
| R270/S6F-30.2Y | 11 | needs_review | 42mm (1 5/8") | 22mm (7/8") | 667 | 1650×1050×1950 | 0/12 |
| R44/ZF06KQE | 12 | verified | 16mm (5/8") | 10mm (3/8") | 92 | 850×700×600 | 14/14 |
| R53/ZF08KQE | 12 | verified | 16mm (5/8") | 10mm (3/8") | 140 | 1050×760×750 | 14/14 |
| R53/ZF09KQE | 12 | verified | 16mm (5/8") | 10mm (3/8") | 140 | 1050×760×750 | 14/14 |
| R53/ZF11KQE | 12 | verified | 16mm (5/8") | 10mm (3/8") | 140 | 1050×760×750 | 14/14 |
| R64/ZF13KQE | 12 | verified | 16mm (5/8") | 10mm (3/8") | 140 | 1050×760×750 | 14/14 |
| R64/ZF15KQE | 12 | verified | 16mm (5/8") | 10mm (3/8") | 140 | 1050×760×750 | 14/14 |
| R65/ZF18KQE | 12 | verified | 16mm (5/8") | 10mm (3/8") | 140 | 1050×760×750 | 14/14 |
| R85/ZF25KQE | 12 | verified | 22mm (7/8") | 12mm (1/2") | 145 | 1050×760×880 | 14/14 |
| R104/ZF28KQE | 12 | verified | 28mm (1 1/8") | 12mm (1/2") | 195 | 1200×900×825 | 14/14 |
| R114/ZF34KQE | 12 | verified | 28mm (1 1/8") | 12mm (1/2") | 210 | 1500×900×850 | 14/14 |
| R124/ZF41KQE | 13 | verified | 42mm (1 5/8") | 16mm (5/8") | 295 | 1650×1000×1000 | 14/14 |
| R134/ZF49KQE | 13 | verified | 42mm (1 5/8") | 16mm (5/8") | 295 | 1650×1000×1000 | 10/10 |
| R65/ZFI20KQE | 13 | verified | 16mm (5/8") | 10mm (3/8") | 140 | 1050×760×750 | 14/14 |
| R104/ZFI26KQE | 13 | verified | 22mm (7/8") | 10mm (3/8") | 145 | 1050×760×880 | 14/14 |
| R114/ZFI36KQE | 13 | verified | 28mm (1 1/8") | 12mm (1/2") | 210 | 1500×900×850 | 14/14 |
| R124/ZFI39KQE | 13 | verified | 42mm (1 5/8") | 16mm (5/8") | 295 | 1650×1000×1000 | 14/14 |
| R134/ZFI50KQE | 13 | verified | 42mm (1 5/8") | 16mm (5/8") | 295 | 1650×1000×1000 | 14/14 |
| R135/ZFI59KQE | 13 | verified | 42mm (1 5/8") | 16mm (5/8") | 295 | 1650×1000×1150 | 14/14 |
| R135/ZFI68KQE | 13 | verified | 52mm (2 1/8") | 22mm (7/8") | 295 | 1650×1000×1150 | 10/10 |
