"""Additional parity checks that do not invent rules."""

from collections import Counter
from datetime import datetime, timedelta
from decimal import Decimal
from pathlib import Path
import re

import openpyxl

path = Path(
    r"c:\Users\Abdallah\Downloads\flower\data\01 Master — Owner & Finance-20261129T172433Z-1-001\01 Master — Owner & Finance\P&L — Finance Operations — LIVE.xlsx"
)
wb = openpyxl.load_workbook(path, data_only=False)


def formula_text(value):
    if isinstance(value, str) and value.startswith("="):
        return value
    text = getattr(value, "text", None)
    if isinstance(text, str) and text.startswith("="):
        return text
    return None


def cached_fallback(formula: str):
    m = re.search(r',(?:"((?:[^"]|"")*)"|(-?\d+(?:\.\d+)?))\)\s*$', formula)
    if not m:
        return None
    if m.group(1) is not None:
        return m.group(1).replace('""', '"')
    return Decimal(m.group(2))


def num(v):
    if v is None or v == "":
        return None
    if isinstance(v, bool):
        return None
    if isinstance(v, (int, float, Decimal)):
        return Decimal(str(v))
    if isinstance(v, str):
        try:
            return Decimal(v)
        except Exception:
            return None
    return None


def cell_value(cell):
    v = cell.value
    f = formula_text(v)
    if f and "COMPUTED_VALUE" in f:
        return cached_fallback(f)
    if f:
        return None  # live formula, no cached result in this cell
    return v


def blank(v):
    return v is None or v == ""


print("=== amount identity flowers/events ===")
for title, cols in [
    ("Ossos Flowers Import — LIVE", dict(sub=4, disc=5, deliv=6, amt=7, cost=8, prov=9, act=14, other=15)),
    ("Ossos Events Import — LIVE", dict(sub=4, disc=5, deliv=6, amt=7, cost=8, prov=9, act=14, other=15)),
]:
    ws = wb[title]
    rel = Counter()
    for r in range(2, 3001):
        a = ws.cell(r, 1).value
        if not isinstance(a, str) or a.startswith("="):
            continue
        D = num(ws.cell(r, cols["sub"]).value)
        E = num(ws.cell(r, cols["disc"]).value)
        F = num(ws.cell(r, cols["deliv"]).value)
        G = num(ws.cell(r, cols["amt"]).value)
        H = num(ws.cell(r, cols["cost"]).value)
        I = num(ws.cell(r, cols["prov"]).value)
        N = num(ws.cell(r, cols["act"]).value)
        O = num(ws.cell(r, cols["other"]).value)
        if None not in (D, E, G):
            if G == D - E:
                rel["G=D-E"] += 1
            elif F is not None and G == D - E + F:
                rel["G=D-E+F"] += 1
            elif F is not None and G == D - E - F:
                rel["G=D-E-F"] += 1
            else:
                rel["G_other"] += 1
        if None not in (G, H, I):
            if I == G - H:
                rel["I=G-H"] += 1
            else:
                rel["I_ne_G-H"] += 1
        if N is not None and F is not None:
            if N == F:
                rel["N=F"] += 1
            elif N == 0 and F != 0:
                rel["N0_F_nonzero"] += 1
            elif F == 0 and N != 0:
                rel["F0_N_nonzero"] += 1
            else:
                rel["N_ne_F"] += 1
        if O == 0:
            rel["O0"] += 1
        elif O is None:
            rel["O_blank"] += 1
        else:
            rel["O_nonzero"] += 1
    print(title, dict(rel))

print("=== chocolate H ===")
ws = wb["Ososs Chocolate Import — LIVE"]
stats = Counter()
examples = []
for r in range(2, 5000):
    a = ws.cell(r, 1).value
    if not isinstance(a, str) or a.startswith("="):
        continue
    c = str(ws.cell(r, 3).value or "")
    d = ws.cell(r, 4).value
    e = ws.cell(r, 5).value
    g = cell_value(ws.cell(r, 7))
    h = cell_value(ws.cell(r, 8))
    if h is None and formula_text(ws.cell(r, 8).value):
        stats["H_anchor_or_unparsed"] += 1
        continue
    if blank(d) or blank(e):
        expected = None
    else:
        prod = num(d) * num(e)
        expected = prod if re.search(r"box|tray", c.lower()) else Decimal(0)
    hn = num(h) if h not in (None, "") else None
    if expected is None:
        ok = h in (None, "")
    elif expected == 0:
        ok = hn == 0
    else:
        ok = hn == expected
        if not ok and hn is not None and abs(hn - expected) < Decimal("0.000001"):
            stats["H_float_drift"] += 1
            ok = False
    stats["H_ok" if ok else "H_mismatch"] += 1
    if not ok and stats["H_mismatch"] + stats["H_float_drift"] <= 8:
        examples.append((r, h, expected, c[:50], d, e))
print(dict(stats))
for ex in examples:
    print(" ", ex)

print("=== signoff payroll cycle ===")
ws = wb["Finance Signoff — LIVE"]
epoch = datetime(1899, 12, 30)
stats = Counter()
for r in range(2, 200):
    m = cell_value(ws.cell(r, 13))
    n = cell_value(ws.cell(r, 14))
    if m in (None, "") and n in (None, ""):
        continue
    mn = num(m)
    if mn is None:
        stats["M_not_numeric"] += 1
        continue
    dt = epoch + timedelta(days=int(mn))
    # day>25 -> next month
    if dt.day > 25:
        year = dt.year + (1 if dt.month == 12 else 0)
        month = 1 if dt.month == 12 else dt.month + 1
        cycle_dt = datetime(year, month, 1)
    else:
        cycle_dt = datetime(dt.year, dt.month, 1)
    expected = cycle_dt.strftime("%b-%Y") + " Payroll"
    # Excel TEXT mmm-yyyy uses locale; stored values looked like Nov-2026
    if n == expected:
        stats["N_ok"] += 1
    else:
        stats["N_mismatch"] += 1
        if stats["N_mismatch"] <= 6:
            print(f"  r{r} serial={mn} date={dt.date()} cached={n!r} expected={expected!r}")
print(dict(stats))

print("=== missing status vs match count ===")
ws = wb["Missing Invoice Control — LIVE"]
stats = Counter()
for r in range(5, 1514):
    inv = cell_value(ws.cell(r, 1))
    matches = cell_value(ws.cell(r, 7))
    status_cell = ws.cell(r, 9).value
    # I5 is a real MAP formula; spill results may be cached values or array
    if formula_text(status_cell) and "COMPUTED_VALUE" in formula_text(status_cell):
        status = cached_fallback(formula_text(status_cell))
    elif formula_text(status_cell):
        status = None
        stats["status_formula_anchor"] += 1
        continue
    else:
        status = status_cell
    if inv in (None, ""):
        continue
    mn = num(matches)
    if mn is None:
        expected = None
        stats["matches_blank"] += 1
        continue
    if mn == 0:
        expected = "WAITING OSSOS UPLOAD / MATCH"
    elif mn > 1:
        expected = "OSSOS / SALES MISMATCH — REVIEW"
    else:
        expected = "OSSOS MATCHED — AUTO APPROVED"
    if status == expected:
        stats["I_ok"] += 1
    else:
        stats["I_mismatch"] += 1
        if stats["I_mismatch"] <= 5:
            print(f"  r{r} matches={matches!r} status={status!r} expected={expected}")
print(dict(stats))

print("=== finance signoff K/L filled ===")
ws = wb["Finance Signoff — LIVE"]
k_filled = l_filled = 0
for r in range(2, 200):
    k = ws.cell(r, 11).value
    l = ws.cell(r, 12).value
    if isinstance(k, str) and not k.startswith("=") and k not in ("",):
        k_filled += 1
    elif k not in (None, "") and not (isinstance(k, str) and k.startswith("=")):
        k_filled += 1
    if l not in (None, "") and not (isinstance(l, str) and str(l).startswith("=")):
        l_filled += 1
print("K_filled", k_filled, "L_filled", l_filled)

print("=== negative gp sample structure flowers ===")
ws = wb["Ossos Flowers Import — LIVE"]
neg = 0
for r in range(3, 3001):
    a = ws.cell(r, 1).value
    if not isinstance(a, str):
        continue
    g, h, n, o = [num(ws.cell(r, c).value) for c in (7, 8, 14, 15)]
    l = num(ws.cell(r, 12).value)
    if l is not None and l < 0:
        neg += 1
        if neg <= 5:
            print(f"  r{r} G={g} H={h} N={n} O={o} L={l} lead_blank={ws.cell(r,2).value in (None,'')}")
print("neg_rows_from_3", neg)
