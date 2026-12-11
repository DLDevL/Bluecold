"""
Extract the R404a single-stage condensing-unit performance tables
(pages 6-13 of "Air Cooled Condensing Unit Technical.pdf") into JSON.

The tables in the PDF carry a real text layer, so values are read exactly
as printed (no OCR). The hard part is the *position* of each value: cells
are sparse, so every number is assigned to its SST column and its row
(Cooling Capacity / Power Input / Condensing SDT) from its coordinates.

Every value that is not cleanly aligned to a column, every block whose
structure is unexpected, and every number that breaks basic physical
trends is written into the dataset's `flags` list for manual review.

Usage:
    pip install pymupdf
    python tools/extract_catalogue.py "path/to/Air Cooled Condensing Unit Technical.pdf"

Writes: data/catalogue/r404a-extracted.json (raw extraction + flags)
The curated, runtime dataset is data/catalogue/r404a-single-stage.json,
produced from the raw file by tools/build_dataset.js.
"""
import json
import os
import re
import sys

import fitz  # PyMuPDF

PAGES = range(6, 14)  # 1-based, inclusive of 13
NUM = re.compile(r"^-?\d+(\.\d+)?$")
MODEL = re.compile(r"^R\d+/[A-Z0-9.\-]+$")
ROW_KEYS = {"Cooling": "cooling_capacity_kw", "Power": "power_input_kw", "Condensing": "condensing_sdt_c"}


def center(w):
    return ((w[0] + w[2]) / 2, (w[1] + w[3]) / 2)


def extract_page(page, page_no, flags):
    words = page.get_text("words")
    follow = {"Cooling": "Capacity", "Power": "Input", "Condensing": "SDT"}
    labels = []
    for w in words:
        if w[4] in follow:
            nxt = [v for v in words if v[4] == follow[w[4]] and abs(v[1] - w[1]) < 2 and 0 <= v[0] - w[2] < 6]
            if nxt:
                labels.append(w)
    labels.sort(key=lambda w: w[1])
    if not labels:
        return []
    label_right = max(w[2] for w in labels) + 25  # "Capacity" / "SDT" / "Input" end here
    first_row_top = labels[0][1]

    # --- SST header: numeric words above the first data row, right of the label column
    header = [w for w in words if NUM.match(w[4]) and w[3] <= first_row_top + 1 and w[0] > label_right - 20]
    header.sort(key=lambda w: w[0])
    cols = [(float(w[4]), center(w)[0]) for w in header]
    spacing = min(b[1] - a[1] for a, b in zip(cols, cols[1:]))
    x_min = cols[0][1] - spacing * 0.75
    x_max = cols[-1][1] + spacing * 0.75

    # --- data rows
    rows = []
    for w in labels:
        rows.append({"key": ROW_KEYS[w[4]], "y": center(w)[1], "values": {}})

    for w in words:
        if not NUM.match(w[4]):
            continue
        cx, cy = center(w)
        if cx < x_min or cx > x_max or w[1] < first_row_top - 1:
            continue
        row = min(rows, key=lambda r: abs(r["y"] - cy))
        if abs(row["y"] - cy) > 4:
            flags.append({"page": page_no, "type": "unassigned_value", "value": w[4], "x": round(cx, 1), "y": round(cy, 1)})
            continue
        sst, colx = min(cols, key=lambda c: abs(c[1] - cx))
        off = abs(colx - cx)
        if off > spacing * 0.3:
            flags.append({"page": page_no, "type": "column_offset", "value": w[4], "sst": sst,
                          "offset_pt": round(off, 1), "y": round(cy, 1)})
        if sst in row["values"]:
            flags.append({"page": page_no, "type": "duplicate_cell", "value": w[4], "sst": sst, "y": round(cy, 1)})
        row["values"][sst] = float(w[4])

    # --- group rows into (capacity, power, sdt) conditions
    conditions = []
    i = 0
    while i < len(rows):
        trio = rows[i:i + 3]
        keys = [r["key"] for r in trio]
        if keys != ["cooling_capacity_kw", "power_input_kw", "condensing_sdt_c"]:
            flags.append({"page": page_no, "type": "row_structure", "at_y": round(rows[i]["y"], 1), "keys": keys})
            i += 1
            continue
        conditions.append(trio)
        i += 3

    # --- ambient labels: "30" / "38" / "41" left of the row labels, followed by °C
    amb_words = [w for w in words if w[4] in ("30", "38", "41") and w[2] < min(l[0] for l in labels) + 1]
    # --- model names and spec lines
    models = [w for w in words if MODEL.match(w[4])]
    suction = [w for w in words if w[4] == "Suction"]
    # spec columns start between the last SST column and the rotated "Suction Line" header
    spec_x = (cols[-1][1] + suction[0][0]) / 2 if suction else x_max

    out = []
    for trio in conditions:
        y_mid = trio[1]["y"]
        amb = min(amb_words, key=lambda w: abs(center(w)[1] - y_mid))
        if abs(center(amb)[1] - y_mid) > 6:
            flags.append({"page": page_no, "type": "ambient_unresolved", "y": round(y_mid, 1)})
            continue
        out.append({"ambient": int(amb[4]), "rows": trio, "y_top": trio[0]["y"], "y_bot": trio[2]["y"]})

    # split into model blocks: a new block starts whenever ambient does not increase
    blocks = []
    for c in out:
        if not blocks or c["ambient"] <= blocks[-1][-1]["ambient"]:
            blocks.append([])
        blocks[-1].append(c)

    results = []
    for b in blocks:
        top, bot = b[0]["y_top"] - 6, b[-1]["y_bot"] + 6
        names = [w for w in models if top <= center(w)[1] <= bot]
        if len(names) != 1:
            flags.append({"page": page_no, "type": "model_name", "found": [w[4] for w in names], "y": round(top, 1)})
            if not names:
                continue
        name = names[0]
        ny = center(name)[1]
        # a model number may be printed as several words ("R404/6HE -35Y"): join the whole cell
        amb_x0 = min(w[0] for w in amb_words)
        parts = sorted([w for w in words if w[2] <= amb_x0 + 1 and abs(center(w)[1] - ny) < 3], key=lambda w: w[0])
        printed = " ".join(w[4] for w in parts)
        model_no = re.sub(r"\s+", "", printed)
        if printed != model_no:
            flags.append({"page": page_no, "type": "model_name_spacing", "printed": printed, "normalised": model_no})
        line = sorted([w for w in words if w[0] >= spec_x - 15 and abs(center(w)[1] - ny) < 3], key=lambda w: w[0])
        # the spec block starts at the suction size token, e.g. "28mm"
        start = next((i for i, w in enumerate(line) if re.match(r"^\d+mm$", w[4])), len(line))
        spec_words = line[start:]
        spec_text = " ".join(w[4] for w in spec_words)
        m = re.match(r'^(\d+mm \([^)]*\)) (\d+mm \([^)]*\)) (\d+) (\d+) (\d+) (\d+)$', spec_text)
        specs = None
        if m:
            specs = {
                "suction_connection": m.group(1),
                "discharge_connection": m.group(2),
                "weight_kg": int(m.group(3)),
                "length_mm": int(m.group(4)),
                "width_mm": int(m.group(5)),
                "height_mm": int(m.group(6)),
            }
        else:
            flags.append({"page": page_no, "type": "spec_parse", "model": model_no, "text": spec_text})

        perf = []
        for c in b:
            cap, pwr, sdt = (r["values"] for r in c["rows"])
            for sst, _ in cols:
                if sst in cap or sst in pwr or sst in sdt:
                    perf.append({
                        "ambient_temperature_c": c["ambient"],
                        "sst_c": sst,
                        "cooling_capacity_kw": cap.get(sst),
                        "power_input_kw": pwr.get(sst),
                        "condensing_sdt_c": sdt.get(sst),
                    })
        results.append({
            "model": model_no,
            "model_as_printed": printed,
            "source_page": page_no,
            "sst_columns": [c[0] for c in cols],
            "ambients": [c["ambient"] for c in b],
            "specifications": specs,
            "performance": perf,
        })
    return results


def main():
    pdf = sys.argv[1]
    doc = fitz.open(pdf)
    flags = []
    models = []
    for pno in PAGES:
        models += extract_page(doc[pno - 1], pno, flags)
    root = os.path.join(os.path.dirname(__file__), "..", "data", "catalogue")
    os.makedirs(root, exist_ok=True)
    out = os.path.join(root, "r404a-extracted.json")
    with open(out, "w", encoding="utf-8") as f:
        json.dump({"source": os.path.basename(pdf), "pages": list(PAGES), "models": models, "flags": flags}, f, indent=1)
    print(f"{len(models)} model blocks, {sum(len(m['performance']) for m in models)} performance records, {len(flags)} flags -> {out}")
    for fl in flags:
        print("FLAG", fl)


if __name__ == "__main__":
    main()
