"""Read-only workbook inspector.

Extracts sheet structure, validations, names, and formula patterns.
Does not modify source workbooks.
"""

from __future__ import annotations

import json
import re
import sys
from collections import Counter, defaultdict
from datetime import datetime, date
from pathlib import Path

import openpyxl
from openpyxl.utils import get_column_letter
from openpyxl.workbook.defined_name import DefinedName

CELL_REF = re.compile(
    r"(?<![A-Z0-9_])(?:'(?P<sq>(?:[^']|'')+)'|(?P<bare>[A-Za-z_][\w.]*))?"
    r"!(?P<cell>\$?[A-Z]{1,3}\$?\d+)(?::(?P<cell2>\$?[A-Z]{1,3}\$?\d+))?"
    r"|(?<![A-Z0-9_'])(?P<local>\$?[A-Z]{1,3}\$?\d+)(?::(?P<local2>\$?[A-Z]{1,3}\$?\d+))?"
)
EXTERNAL = re.compile(r"\[([^\]]+)\]")
FUNC = re.compile(r"(?<![A-Z0-9_])([A-Z][A-Z0-9.]*)\s*\(")
ROW_NUM = re.compile(r"(\$?[A-Z]{1,3})\$?\d+")


def json_default(obj):
    if isinstance(obj, (datetime, date)):
        return obj.isoformat()
    return str(obj)


def formula_text(value) -> str | None:
    if value is None:
        return None
    if isinstance(value, str) and value.startswith("="):
        return value
    # ArrayFormula
    text = getattr(value, "text", None)
    if isinstance(text, str) and text.startswith("="):
        return text
    return None


def normalize_pattern(formula: str) -> str:
    """Collapse row numbers so copied-down formulas share one pattern."""
    return ROW_NUM.sub(r"\1#", formula)


def sheet_refs(formula: str) -> list[str]:
    names = []
    for m in re.finditer(r"'((?:[^']|'')+)'!|((?:\[.*?\]|[^'!\s][^!]*)?[\w .&-]+?)!", formula):
        if m.group(1):
            names.append(m.group(1).replace("''", "'"))
        elif m.group(2):
            names.append(m.group(2))
    return names


def header_rows(ws, limit=12):
    rows = []
    max_col = min(ws.max_column or 1, 80)
    max_row = min(ws.max_row or 1, limit)
    for r in range(1, max_row + 1):
        cells = []
        for c in range(1, max_col + 1):
            cell = ws._cells.get((r, c))
            if cell is None or cell.value is None:
                continue
            val = cell.value
            if formula_text(val):
                cells.append({"col": get_column_letter(c), "formula": formula_text(val)})
            else:
                text = str(val).replace("\n", " ").strip()
                if text:
                    cells.append({"col": get_column_letter(c), "text": text[:180]})
        if cells:
            rows.append({"row": r, "cells": cells})
    return rows


def column_profile(ws):
    """Per-column header guess, value kinds, and formula pattern."""
    cells = ws._cells
    if not cells:
        return []
    by_col = defaultdict(list)
    for (r, c), cell in cells.items():
        if cell.value is not None:
            by_col[c].append((r, cell))

    # Header candidate: among first 8 rows, the row with the most short text cells.
    text_counts = Counter()
    for c, items in by_col.items():
        for r, cell in items:
            if r <= 8 and isinstance(cell.value, str) and not cell.value.startswith("=") and len(cell.value) < 80:
                text_counts[r] += 1
    header_row = text_counts.most_common(1)[0][0] if text_counts else None

    profiles = []
    for c in sorted(by_col):
        items = by_col[c]
        kinds = Counter()
        patterns = Counter()
        first_formula = None
        formula_count = 0
        value_count = 0
        header = None
        samples = []
        for r, cell in items:
            f = formula_text(cell.value)
            if f:
                formula_count += 1
                patterns[normalize_pattern(f)] += 1
                if first_formula is None:
                    first_formula = {"cell": f"{get_column_letter(c)}{r}", "formula": f}
            else:
                value_count += 1
                kinds[type(cell.value).__name__] += 1
                if header_row and r == header_row and isinstance(cell.value, str):
                    header = str(cell.value).replace("\n", " ").strip()
                elif header is None and r <= 6 and isinstance(cell.value, str) and not str(cell.value).startswith("="):
                    header = str(cell.value).replace("\n", " ").strip()
                if len(samples) < 3 and r != header_row and not isinstance(cell.value, str):
                    samples.append(str(cell.value)[:40])
        profiles.append(
            {
                "col": get_column_letter(c),
                "header": header,
                "formula_cells": formula_count,
                "value_cells": value_count,
                "value_types": dict(kinds),
                "formula_patterns": patterns.most_common(3),
                "first_formula": first_formula,
                "non_text_samples": samples,
            }
        )
    return profiles, header_row


def data_validations(ws):
    out = []
    dvs = getattr(ws, "data_validations", None)
    if not dvs:
        return out
    for dv in dvs.dataValidation:
        out.append(
            {
                "sqref": str(dv.sqref),
                "type": dv.type,
                "operator": dv.operator,
                "formula1": dv.formula1,
                "formula2": dv.formula2,
                "allow_blank": dv.allow_blank,
                "show_error": dv.showErrorMessage,
                "error_title": dv.errorTitle,
                "error": dv.error,
                "prompt_title": dv.promptTitle,
                "prompt": dv.prompt,
            }
        )
    return out


def conditional_formats(ws):
    out = []
    cf = getattr(ws, "conditional_formatting", None)
    if not cf:
        return out
    rules_map = getattr(cf, "_cf_rules", {})
    for sqref, rules in rules_map.items():
        for rule in rules:
            formulas = list(getattr(rule, "formula", None) or [])
            out.append(
                {
                    "range": str(sqref),
                    "type": rule.type,
                    "operator": getattr(rule, "operator", None),
                    "formula": formulas,
                    "dxf": bool(getattr(rule, "dxf", None)),
                    "priority": getattr(rule, "priority", None),
                }
            )
    return out


def protections(ws):
    p = ws.protection
    return {
        "sheet": bool(p.sheet),
        "password_set": bool(getattr(p, "password", None) or getattr(p, "hashValue", None)),
        "auto_filter": bool(getattr(p, "autoFilter", True) is False),
        "insert_rows": bool(getattr(p, "insertRows", True) is False),
        "delete_rows": bool(getattr(p, "deleteRows", True) is False),
        "format_cells": bool(getattr(p, "formatCells", True) is False),
        "sort": bool(getattr(p, "sort", True) is False),
    }


def defined_names(wb):
    out = []
    defined = wb.defined_names
    names = list(defined)
    for name in names:
        defn = defined[name]
        items = defn if isinstance(defn, list) else [defn]
        for item in items:
            attr = getattr(item, "attr_text", None)
            out.append(
                {
                    "name": name,
                    "attr": attr,
                    "hidden": bool(getattr(item, "hidden", False)),
                    "local_sheet_id": getattr(item, "localSheetId", None),
                }
            )
    return out


def tables(ws):
    out = []
    for name, table in ws.tables.items():
        out.append(
            {
                "name": name,
                "displayName": table.displayName,
                "ref": table.ref,
                "header_row_count": table.headerRowCount,
                "totals": table.totalsRowCount,
                "columns": [c.name for c in table.tableColumns],
            }
        )
    return out


def inspect(path: Path) -> dict:
    print(f"LOADING {path.name}", flush=True)
    wb = openpyxl.load_workbook(path, data_only=False, read_only=False, keep_links=True)
    print(f"  sheets={len(wb.sheetnames)}", flush=True)

    external = []
    for link in getattr(wb, "_external_links", []) or []:
        external.append(str(getattr(link, "file_link", None) or link))

    sheets = []
    all_patterns = []
    functions = Counter()
    external_formula_hits = []
    dummy_hits = []
    cross = defaultdict(Counter)

    for ws in wb.worksheets:
        print(f"  sheet {ws.title!r} state={ws.sheet_state} cells={len(ws._cells)}", flush=True)
        profiles, header_row = column_profile(ws)
        formula_patterns = Counter()
        pattern_example = {}
        pattern_sheets = defaultdict(set)
        n_formula = 0
        n_value = 0
        comments = 0
        for (r, c), cell in ws._cells.items():
            if cell.comment:
                comments += 1
            f = formula_text(cell.value)
            if not f:
                if cell.value is not None:
                    n_value += 1
                continue
            n_formula += 1
            pat = normalize_pattern(f)
            formula_patterns[pat] += 1
            if pat not in pattern_example:
                pattern_example[pat] = {
                    "cell": f"{get_column_letter(c)}{r}",
                    "formula": f[:2000],
                }
            for fn in FUNC.findall(f.upper()):
                functions[fn] += 1
            if "DUMMYFUNCTION" in f.upper():
                if len(dummy_hits) < 40:
                    dummy_hits.append({"sheet": ws.title, "cell": f"{get_column_letter(c)}{r}", "formula": f[:500]})
            ext = EXTERNAL.findall(f)
            if ext and len(external_formula_hits) < 40:
                external_formula_hits.append(
                    {"sheet": ws.title, "cell": f"{get_column_letter(c)}{r}", "refs": ext[:6], "formula": f[:500]}
                )
            for ref in sheet_refs(f):
                # strip external [n] prefix for sheet name
                clean = re.sub(r"^\[.*?\]", "", ref).strip()
                if clean and clean != ws.title:
                    cross[ws.title][clean] += 1

        pat_list = []
        for pat, count in formula_patterns.most_common():
            ex = pattern_example[pat]
            item = {
                "sheet": ws.title,
                "pattern": pat[:1500],
                "count": count,
                "example_cell": ex["cell"],
                "example_formula": ex["formula"],
            }
            pat_list.append(item)
            all_patterns.append(item)

        merged = [str(m) for m in list(ws.merged_cells.ranges)[:40]]
        sheets.append(
            {
                "title": ws.title,
                "state": ws.sheet_state,
                "dimensions": ws.dimensions,
                "max_row": ws.max_row,
                "max_column": ws.max_column,
                "max_column_letter": get_column_letter(ws.max_column or 1),
                "n_cells": len(ws._cells),
                "n_formula_cells": n_formula,
                "n_value_cells": n_value,
                "n_comments": comments,
                "freeze_panes": str(ws.freeze_panes) if ws.freeze_panes else None,
                "auto_filter": str(ws.auto_filter.ref) if ws.auto_filter and ws.auto_filter.ref else None,
                "merged_ranges_sample": merged,
                "merged_count": len(ws.merged_cells.ranges),
                "tables": tables(ws),
                "protection": protections(ws),
                "data_validations": data_validations(ws),
                "conditional_formatting": conditional_formats(ws),
                "header_row_guess": header_row,
                "header_preview": header_rows(ws),
                "columns": profiles,
                "formula_pattern_count": len(pat_list),
                "formula_patterns": pat_list,
            }
        )

    # chartsheets
    charts = []
    for ch in getattr(wb, "chartsheets", []) or []:
        charts.append({"title": ch.title, "state": ch.sheet_state})

    result = {
        "file": path.name,
        "path": str(path),
        "sheet_count": len(wb.worksheets),
        "sheet_names_in_order": [ws.title for ws in wb.worksheets],
        "chartsheets": charts,
        "defined_names": defined_names(wb),
        "external_links": external,
        "functions": functions.most_common(),
        "external_formula_hits": external_formula_hits,
        "dummyfunction_hits": dummy_hits,
        "cross_sheet_edges": {src: dict(dst) for src, dst in cross.items()},
        "sheets": sheets,
    }
    wb.close()
    return result


def main():
    paths = [Path(p) for p in sys.argv[1:]]
    out_dir = Path(sys.argv[-1]) if False else None
    # args: files... --out dir
    files = []
    out = Path("audit-raw")
    args = sys.argv[1:]
    i = 0
    while i < len(args):
        if args[i] == "--out":
            out = Path(args[i + 1])
            i += 2
        else:
            files.append(Path(args[i]))
            i += 1
    out.mkdir(parents=True, exist_ok=True)
    for path in files:
        data = inspect(path)
        dest = out / (path.stem.replace(" ", "_")[:80] + ".json")
        dest.write_text(json.dumps(data, ensure_ascii=False, indent=2, default=json_default), encoding="utf-8")
        print(f"WROTE {dest} bytes={dest.stat().st_size}", flush=True)


if __name__ == "__main__":
    main()
