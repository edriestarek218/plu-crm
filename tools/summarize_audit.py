"""Print a compact structural summary of extracted workbook JSON."""

import json
from pathlib import Path

p = Path(r"c:\Users\Abdallah\Downloads\flower\plu\audit-raw")
out = Path(r"c:\Users\Abdallah\Downloads\flower\plu\audit-raw\SUMMARY.txt")
lines = []


def w(s=""):
    lines.append(s)


for f in sorted(p.glob("*.json")):
    d = json.loads(f.read_text(encoding="utf-8"))
    w("=" * 80)
    w(f"FILE {d['file']}")
    w(f"SHEETS {d['sheet_names_in_order']}")
    w(f"CHARTS {d['chartsheets']}")
    w(f"EXTERNAL_LINKS {d['external_links']}")
    w(f"DEFINED_NAMES {len(d['defined_names'])}")
    for n in d["defined_names"]:
        attr = (n["attr"] or "").replace("\n", " ")
        w(f"  NAME {n['name']} | {attr[:300]} | hidden={n['hidden']} local={n['local_sheet_id']}")
    w("FUNCTIONS")
    for fn, c in d["functions"]:
        w(f"  {fn}: {c}")
    w(f"DUMMY {len(d['dummyfunction_hits'])}")
    for h in d["dummyfunction_hits"][:30]:
        w(f"  {h['sheet']} {h['cell']} {h['formula'][:300]}")
    w(f"EXTERNAL FORMULA HITS {len(d['external_formula_hits'])}")
    for h in d["external_formula_hits"][:30]:
        w(f"  {h['sheet']} {h['cell']} refs={h['refs']} {h['formula'][:240]}")
    w("CROSS")
    for src, dst in d["cross_sheet_edges"].items():
        w(f"  {src} -> {dst}")
    for s in d["sheets"]:
        w("-" * 60)
        w(
            f"SHEET {s['title']!r} state={s['state']} dim={s['dimensions']} "
            f"formulas={s['n_formula_cells']} values={s['n_value_cells']} "
            f"comments={s['n_comments']} freeze={s['freeze_panes']} "
            f"filter={s['auto_filter']} merged={s['merged_count']} "
            f"header_row={s['header_row_guess']}"
        )
        w(f"  PROT {s['protection']}")
        w(f"  TABLES {json.dumps(s['tables'], ensure_ascii=False)[:1500]}")
        w(f"  DV {len(s['data_validations'])}")
        for dv in s["data_validations"]:
            w(
                f"   DV {dv['sqref']} type={dv['type']} op={dv['operator']} "
                f"f1={str(dv['formula1'])[:200]} f2={str(dv['formula2'])[:80]} "
                f"err={dv['error']}"
            )
        w(f"  CF {len(s['conditional_formatting'])}")
        for cf in s["conditional_formatting"][:20]:
            w(f"   CF {cf['range']} type={cf['type']} op={cf['operator']} formula={cf['formula']}")
        w(f"  PATTERNS {s['formula_pattern_count']}")
        for pat in s["formula_patterns"]:
            formula = pat["example_formula"].replace("\n", " ")
            w(f"   n={pat['count']:5d} {pat['example_cell']:8} {formula[:400]}")
        w("  COLUMNS")
        for col in s["columns"]:
            hdr = (col["header"] or "").replace("\n", " ")[:70]
            fp = ""
            if col["formula_patterns"]:
                fp = str(col["formula_patterns"][0][0])[:100]
            w(
                f"   {col['col']:4} F={col['formula_cells']:5} V={col['value_cells']:5} "
                f"types={col['value_types']} | {hdr} | {fp}"
            )
        w("  HEADER PREVIEW")
        for row in s["header_preview"]:
            texts = []
            for cell in row["cells"][:40]:
                if "text" in cell:
                    texts.append(f"{cell['col']}:{cell['text'][:40]}")
                else:
                    texts.append(f"{cell['col']}:=...")
            w(f"   r{row['row']} {texts}")

out.write_text("\n".join(lines), encoding="utf-8")
print(f"wrote {out} lines={len(lines)} bytes={out.stat().st_size}")
