"""
Independent cross-check of tools/extract_catalogue.py.

extract_catalogue.py assigns each value to the SST column whose header is
nearest. This script instead uses the table's drawn grid (vector lines in
the PDF): a value belongs to the SST cell whose left/right borders contain
it. For every value in data/catalogue/r404a-extracted.json, the two methods
must agree on (page, row y, SST, value), and every number found in a grid
cell must exist in the extraction. Any disagreement is printed and the
script exits non-zero.

Usage:
    python tools/verify_extraction.py "path/to/Air Cooled Condensing Unit Technical.pdf"
"""
import json
import os
import re
import sys

import fitz

NUM = re.compile(r"^-?\d+(\.\d+)?$")


def grid_cells(page, header_y, x_lo, x_hi):
    xs = []
    for dr in page.get_drawings():
        for it in dr["items"]:
            if it[0] == "l":
                a, b = it[1], it[2]
                if abs(a.x - b.x) < 0.5 and abs(a.y - b.y) > 5 and min(a.y, b.y) <= header_y + 12:
                    xs.append(a.x)
            elif it[0] == "re":
                r = it[1]
                if r.width < 1.5 and r.height > 5 and r.y0 <= header_y + 12:
                    xs.append(r.x0)
    xs = sorted(x for x in xs if x_lo - 12 <= x <= x_hi + 12)
    merged = []
    for x in xs:
        if not merged or x - merged[-1] > 3:
            merged.append(x)
    return list(zip(merged, merged[1:]))


def main():
    pdf = sys.argv[1]
    root = os.path.join(os.path.dirname(__file__), "..", "data", "catalogue")
    data = json.load(open(os.path.join(root, "r404a-extracted.json"), encoding="utf-8"))
    doc = fitz.open(pdf)

    # (page, sst, value) multiset from the extraction
    extracted = {}
    for m in data["models"]:
        for r in m["performance"]:
            for k in ("cooling_capacity_kw", "power_input_kw", "condensing_sdt_c"):
                if r[k] is not None:
                    key = (m["source_page"], r["sst_c"], r[k])
                    extracted[key] = extracted.get(key, 0) + 1

    found = {}
    problems = 0
    for pno in data["pages"]:
        page = doc[pno - 1]
        words = page.get_text("words")
        first_cc = min(w[1] for w in words if w[4] == "Capacity")
        header = sorted([w for w in words if NUM.match(w[4]) and w[3] <= first_cc + 1 and w[0] > 120], key=lambda w: w[0])
        hy = header[0][1]
        cells = grid_cells(page, hy, header[0][0], header[-1][2])
        cell_sst = {}
        for c in cells:
            hs = [w for w in header if c[0] <= (w[0] + w[2]) / 2 <= c[1]]
            if len(hs) == 1:
                cell_sst[c] = float(hs[0][4])
        if len(cell_sst) != len(header):
            print(f"page {pno}: grid has {len(cell_sst)} SST cells but {len(header)} headers")
            problems += 1
            continue
        lo, hi = min(c[0] for c in cell_sst), max(c[1] for c in cell_sst)
        for w in words:
            if not NUM.match(w[4]) or w[1] <= hy + 2:
                continue
            cx = (w[0] + w[2]) / 2
            if not (lo <= cx <= hi):
                continue
            cell = [c for c in cell_sst if c[0] <= w[0] - 0.5 and w[2] <= c[1] + 0.5]
            if len(cell) != 1:
                print(f"page {pno}: value {w[4]} at x={w[0]:.1f}-{w[2]:.1f} crosses a cell border")
                problems += 1
                continue
            key = (pno, cell_sst[cell[0]], float(w[4]))
            found[key] = found.get(key, 0) + 1

    for key in set(found) | set(extracted):
        if found.get(key, 0) != extracted.get(key, 0):
            print("MISMATCH page/sst/value", key, "grid:", found.get(key, 0), "extracted:", extracted.get(key, 0))
            problems += 1

    total = sum(found.values())
    print(f"grid check: {total} values located by cell borders, {sum(extracted.values())} in extraction, {problems} problems")
    sys.exit(1 if problems else 0)


if __name__ == "__main__":
    main()
