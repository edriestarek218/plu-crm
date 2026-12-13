"""Structure-only profile of the client source files.

Records sheet visibility, dimensions, formula/validation counts, header labels and
document headings. Never writes cell values, so the output carries no personal data.
Usage: python scripts/profile_sources.py <data_dir> <out_json>
"""
import json
import re
import sys
import zipfile
from collections import Counter
from pathlib import Path

import openpyxl

REF = re.compile(r"\$?[A-Z]{1,3}\$?\d+")


def classify(rel: str) -> str:
    name = rel.lower()
    if "do not use" in name or "superseded" in name:
        return "deprecated"
    if "archive" in name or "backup" in name or "recovery snapshot" in name or "pre-repair" in name:
        return "historical data"
    if "test" in name or "sandbox" in name or "dummy" in name:
        return "acceptance test"
    if "template" in name:
        return "existing operational rule"
    if "jds, kpis" in name:
        return "management discussion draft"
    if name.endswith(".pdf") or name.endswith(".docx"):
        return "existing operational rule"
    if "live" in name or "new" in name or "monthly operations input" in name or name.endswith(".xlsx"):
        return "existing operational rule"
    return "unclear"


def header_row(ws):
    for row in ws.iter_rows(min_row=1, max_row=min(ws.max_row or 1, 8), values_only=True):
        labels = [str(v).strip()[:60] for v in row if isinstance(v, str) and v.strip()]
        if len(labels) >= 3:
            return labels[:60]
    return []


def profile_xlsx(path: Path):
    wb = openpyxl.load_workbook(path, read_only=False, data_only=False)
    sheets = []
    for ws in wb.worksheets:
        formulas = 0
        patterns = Counter()
        for row in ws.iter_rows():
            for cell in row:
                value = cell.value
                if isinstance(value, str) and value.startswith("="):
                    formulas += 1
                    patterns[REF.sub("R", value)[:140]] += 1
        validations = [
            {"type": dv.type, "sqref": str(dv.sqref)[:80], "formula1": (dv.formula1 or "")[:120]}
            for dv in ws.data_validations.dataValidation
        ]
        sheets.append({
            "title": ws.title,
            "state": ws.sheet_state,
            "rows": ws.max_row,
            "cols": ws.max_column,
            "formula_cells": formulas,
            "top_formula_patterns": [p for p, _ in patterns.most_common(8)],
            "validations": validations[:20],
            "validation_count": len(validations),
            "headers": header_row(ws),
            "protected": bool(ws.protection.sheet),
        })
    defined = [name for name in wb.defined_names] if hasattr(wb.defined_names, "__iter__") else []
    return {"sheets": sheets, "defined_names": list(defined)[:50]}


def profile_docx(path: Path):
    import docx

    document = docx.Document(str(path))
    headings = [p.text.strip()[:160] for p in document.paragraphs if p.style.name.lower().startswith(("heading", "title")) and p.text.strip()]
    return {"headings": headings[:120], "paragraphs": len(document.paragraphs), "tables": len(document.tables)}


def main():
    data_dir = Path(sys.argv[1])
    out = Path(sys.argv[2])
    files = []
    for path in sorted(data_dir.rglob("*")):
        if not path.is_file() or "reports" in path.parts or "synthetic" in path.parts:
            continue
        rel = str(path.relative_to(data_dir))
        entry = {"path": rel, "type": path.suffix.lstrip(".").lower(), "bytes": path.stat().st_size, "classification": classify(rel)}
        try:
            if entry["type"] == "xlsx":
                entry.update(profile_xlsx(path))
            elif entry["type"] == "docx":
                entry.update(profile_docx(path))
            elif entry["type"] == "pdf":
                with open(path, "rb") as handle:
                    entry["pages_hint"] = handle.read().count(b"/Type /Page") or None
        except (zipfile.BadZipFile, OSError, KeyError, ValueError) as error:
            entry["error"] = str(error)[:200]
        files.append(entry)
        print(f"profiled {rel}", file=sys.stderr)
    out.parent.mkdir(parents=True, exist_ok=True)
    out.write_text(json.dumps({"files": files}, ensure_ascii=False, indent=1), encoding="utf-8")


if __name__ == "__main__":
    main()
