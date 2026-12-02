"""Dump non-cached formulas, instruction text, and parity checks."""

from __future__ import annotations

import re
from collections import Counter, defaultdict
from decimal import Decimal, ROUND_HALF_UP
from pathlib import Path

import openpyxl
from openpyxl.utils import get_column_letter

FILES = [
    Path(
        r"c:\Users\Abdallah\Downloads\flower\data\01 Master — Owner & Finance-20261129T172433Z-1-001\01 Master — Owner & Finance\P&L — Finance Operations — LIVE.xlsx"
    ),
    Path(
        r"c:\Users\Abdallah\Downloads\flower\data\01 Master — Owner & Finance-20261129T172433Z-1-001\01 Master — Owner & Finance\P&L — Owner Finance & Payroll — LIVE.xlsx"
    ),
]
OUT = Path(r"c:\Users\Abdallah\Downloads\flower\plu\audit-raw\REAL_FORMULAS.txt")


def formula_text(value):
    if isinstance(value, str) and value.startswith("="):
        return value
    text = getattr(value, "text", None)
    if isinstance(text, str) and text.startswith("="):
        return text
    return None


def cached_fallback(formula: str):
    """Second argument of IFERROR(DUMMYFUNCTION(...), fallback)."""
    if "COMPUTED_VALUE" not in formula and "DUMMYFUNCTION" not in formula:
        return None
    # fallback is the last quoted or numeric arg before closing parens of IFERROR
    m = re.search(r',(?:"((?:[^"]|"")*)"|(-?\d+(?:\.\d+)?))\)\s*$', formula)
    if not m:
        return None
    if m.group(1) is not None:
        return m.group(1).replace('""', '"')
    return m.group(2)


lines = []


def w(s=""):
    lines.append(s)


for path in FILES:
    w("=" * 88)
    w(path.name)
    wb = openpyxl.load_workbook(path, data_only=False)
    for ws in wb.worksheets:
        w("-" * 88)
        w(f"SHEET {ws.title!r} state={ws.sheet_state}")
        # comments
        for (r, c), cell in ws._cells.items():
            if cell.comment:
                w(f"  COMMENT {get_column_letter(c)}{r}: {cell.comment.text[:500]!r}")
        # full non-cached formulas
        real = []
        for (r, c), cell in sorted(ws._cells.items()):
            f = formula_text(cell.value)
            if not f:
                continue
            if "COMPUTED_VALUE" in f:
                continue
            real.append((r, c, f))
        w(f"  REAL_FORMULAS {len(real)}")
        for r, c, f in real:
            w(f"  {get_column_letter(c)}{r}")
            w("    " + f)
        # instruction-like text blocks (sheets with few rows or first 30 text rows)
        if len(ws._cells) < 400 or ws.title.startswith("START") or "Acceptance" in ws.title:
            w("  TEXT")
            for (r, c), cell in sorted(ws._cells.items()):
                if isinstance(cell.value, str) and not cell.value.startswith("="):
                    w(f"    {get_column_letter(c)}{r}: {cell.value.replace(chr(10), ' | ')}")
    wb.close()

# Parity for local arithmetic formulas on Flowers, Events, Chocolate
w("=" * 88)
w("PARITY")
fin = FILES[0]
wb = openpyxl.load_workbook(fin, data_only=False)


def num(v):
    if v is None or v == "":
        return None
    if isinstance(v, bool):
        return None
    if isinstance(v, (int, float)):
        return Decimal(str(v))
    if isinstance(v, str):
        try:
            return Decimal(v)
        except Exception:
            return None
    return None


def blank(v):
    return v is None or v == ""


def parity_invoice(ws):
    """K duplicate, L GP, M status. Compare formula intent to cached spill values."""
    # Build invoice -> rows
    rows = []
    invoices = []
    for r in range(2, (ws.max_row or 1) + 1):
        a = ws.cell(r, 1).value
        if a is None or a == "" or (isinstance(a, str) and a.startswith("=")):
            # header or formula-only
            if r == 1:
                continue
            # stop? there may be gaps. skip empty
            if a is None or a == "":
                continue
        if isinstance(a, str) and a.startswith("="):
            continue
        if not isinstance(a, str):
            continue
        rows.append(r)
        invoices.append(a.strip())
    counts = Counter(invoices)
    stats = Counter()
    examples = []
    status_counts = Counter()
    gp_float_drift = []
    for r, inv in zip(rows, invoices):
        b = ws.cell(r, 2).value
        g = ws.cell(r, 7).value
        h = ws.cell(r, 8).value
        n = ws.cell(r, 14).value
        o = ws.cell(r, 15).value
        k_cached = ws.cell(r, 11).value
        l_cached = ws.cell(r, 12).value
        m_cached = ws.cell(r, 13).value
        # row 2 formulas are the array formulas themselves; cached results live in the IFERROR fallback? 
        # For Flowers, K2/L2/M2 ARE the formulas, so cached displayed value is not in the cell.
        # Subsequent rows store computed spill as plain values.
        expected_k = counts[inv]
        incomplete = blank(g) or blank(h) or blank(n) or blank(o)
        if incomplete:
            expected_l = None
        else:
            expected_l = num(g) - num(h) - num(n) - num(o)
        if expected_k > 1:
            expected_m = "DUPLICATE INVOICE"
        elif blank(b):
            expected_m = "MISSING LEAD ID"
        elif incomplete:
            expected_m = "INCOMPLETE DIRECT COSTS"
        elif expected_l is not None and expected_l < 0:
            expected_m = "NEGATIVE GP — REVIEW"
        else:
            expected_m = "READY"
        status_counts[expected_m] += 1

        def same_num(cached, expected):
            if expected is None:
                return cached in (None, "")
            cn = num(cached)
            if cn is None:
                return False
            return cn == expected

        # Skip the formula anchor row for value compare if the cell is a formula
        k_is_formula = formula_text(k_cached) is not None
        l_is_formula = formula_text(l_cached) is not None
        m_is_formula = formula_text(m_cached) is not None
        if not k_is_formula and k_cached != expected_k and not (isinstance(k_cached, float) and int(k_cached) == expected_k):
            stats["K_mismatch"] += 1
            if len(examples) < 12:
                examples.append(f"K {ws.title} r{r} {inv} cached={k_cached!r} expected={expected_k}")
        else:
            stats["K_ok"] += 1
        if not l_is_formula:
            if expected_l is None:
                ok = l_cached in (None, "")
            else:
                cn = num(l_cached)
                ok = cn is not None and cn == expected_l
                if cn is not None and not ok:
                    # float drift?
                    if abs(cn - expected_l) < Decimal("0.000001"):
                        stats["L_float_drift"] += 1
                        if len(gp_float_drift) < 8:
                            gp_float_drift.append(f"L {ws.title} r{r} cached={cn} exact={expected_l}")
                        ok = False
            if ok:
                stats["L_ok"] += 1
            else:
                if not (num(l_cached) is not None and expected_l is not None and abs(num(l_cached) - expected_l) < Decimal("0.000001")):
                    stats["L_mismatch"] += 1
                    if len(examples) < 20:
                        examples.append(f"L {ws.title} r{r} {inv} cached={l_cached!r} expected={expected_l}")
        if not m_is_formula:
            if m_cached != expected_m:
                stats["M_mismatch"] += 1
                if len(examples) < 24:
                    examples.append(f"M {ws.title} r{r} {inv} cached={m_cached!r} expected={expected_m} K={expected_k} L={expected_l} Bblank={blank(b)} incomplete={incomplete}")
            else:
                stats["M_ok"] += 1
        # Ososs provisional vs calculated GP when costs complete and delivery/other are 0? 
        # I = net_profit provisional. Not the same formula. Record when both numeric and differ.
        i_val = num(ws.cell(r, 9).value)
        if expected_l is not None and i_val is not None and i_val != expected_l:
            stats["I_ne_L"] += 1
        elif expected_l is not None and i_val is not None:
            stats["I_eq_L"] += 1
    w(f"{ws.title} data_rows={len(rows)} unique_invoices={len(counts)} dup_invoices={sum(1 for v in counts.values() if v>1)}")
    w(f"  status_expected {dict(status_counts)}")
    w(f"  stats {dict(stats)}")
    for ex in examples:
        w("  " + ex)
    for ex in gp_float_drift:
        w("  DRIFT " + ex)
    # missing lead blanks
    blank_lead = sum(1 for r in rows if blank(ws.cell(r, 2).value))
    w(f"  blank_lead_id={blank_lead}")


def parity_chocolate(ws):
    rows = []
    for r in range(2, (ws.max_row or 1) + 1):
        a = ws.cell(r, 1).value
        if not isinstance(a, str) or a.startswith("="):
            continue
        rows.append(r)
    stats = Counter()
    examples = []
    box_stats = Counter()
    for r in rows:
        a = ws.cell(r, 1).value
        c = ws.cell(r, 3).value or ""
        d = ws.cell(r, 4).value
        e = ws.cell(r, 5).value
        g = ws.cell(r, 7).value
        h = ws.cell(r, 8).value
        g_formula = formula_text(g) is not None
        h_formula = formula_text(h) is not None
        if blank(d) or blank(e):
            expected_g = None
        else:
            expected_g = num(d) * num(e)
        name = str(c).lower()
        is_box = bool(re.search(r"box|tray", name))
        if expected_g is None:
            expected_h = None
        elif is_box:
            expected_h = expected_g
        else:
            expected_h = Decimal(0)
        box_stats["box" if is_box else "other"] += 1
        if not g_formula:
            cn = num(g) if expected_g is not None else None
            if expected_g is None:
                ok = g in (None, "")
            else:
                ok = cn == expected_g
            stats["G_ok" if ok else "G_mismatch"] += 1
            if not ok and len(examples) < 12:
                examples.append(f"G r{r} cached={g!r} expected={expected_g} D={d} E={e}")
        if not h_formula:
            # cached may be formula dummy with fallback
            hf = formula_text(h)
            cached = h
            if hf:
                cached = cached_fallback(hf)
                # numeric string
            if expected_h is None:
                ok = cached in (None, "", '""')
            elif expected_h == 0:
                ok = cached in (0, 0.0, "0", "0.0", Decimal(0)) or num(cached) == 0
            else:
                ok = num(cached) == expected_h
            stats["H_ok" if ok else "H_mismatch"] += 1
            if not ok and stats["H_mismatch"] <= 8:
                examples.append(f"H r{r} cached={cached!r} expected={expected_h} name={str(c)[:60]!r} is_box={is_box}")
    w(f"Chocolate rows={len(rows)} box_split={dict(box_stats)} stats={dict(stats)}")
    for ex in examples:
        w("  " + ex)


for title in ["Ossos Flowers Import — LIVE", "Ossos Events Import — LIVE"]:
    parity_invoice(wb[title])
parity_chocolate(wb["Ososs Chocolate Import — LIVE"])

# Orders import: locate anchor formulas and value distributions for L status
ws = wb["Ososs Orders Import — LIVE"]
w("ORDERS IMPORT status values")
status = Counter()
for r in range(2, 3001):
    cell = ws.cell(r, 12).value
    f = formula_text(cell)
    if f and "COMPUTED_VALUE" in f:
        fb = cached_fallback(f)
        if fb not in (None, ""):
            status[str(fb)] += 1
    elif isinstance(cell, str):
        status[cell] += 1
w(str(dict(status)))

# duplicate invoices within flowers
w("FLOWERS duplicate invoice keys")
ws = wb["Ossos Flowers Import — LIVE"]
inv = Counter()
for r in range(2, 3001):
    a = ws.cell(r, 1).value
    if isinstance(a, str) and not a.startswith("="):
        inv[a] += 1
dups = [(k, v) for k, v in inv.items() if v > 1]
w(f"dup groups={len(dups)} {dups[:20]}")

ws = wb["Ossos Events Import — LIVE"]
inv = Counter()
for r in range(2, 3001):
    a = ws.cell(r, 1).value
    if isinstance(a, str) and not a.startswith("="):
        inv[a] += 1
dups = [(k, v) for k, v in inv.items() if v > 1]
w(f"EVENTS dup groups={len(dups)} {dups[:20]}")

# shared invoices between flowers and events
fb = set()
ws = wb["Ossos Flowers Import — LIVE"]
for r in range(2, 3001):
    a = ws.cell(r, 1).value
    if isinstance(a, str) and not a.startswith("="):
        fb.add(a)
ev = set()
ws = wb["Ossos Events Import — LIVE"]
for r in range(2, 3001):
    a = ws.cell(r, 1).value
    if isinstance(a, str) and not a.startswith("="):
        ev.add(a)
w(f"flowers invoices={len(fb)} events={len(ev)} overlap={len(fb & ev)} sample={list(fb & ev)[:10]}")

# chocolate invoices not in flowers
ch = set()
ws = wb["Ososs Chocolate Import — LIVE"]
for r in range(2, 5000):
    a = ws.cell(r, 1).value
    if isinstance(a, str) and not a.startswith("="):
        ch.add(a)
w(f"chocolate distinct invoices={len(ch)} in flowers={len(ch & fb)} in events={len(ch & ev)} in neither={len(ch - fb - ev)}")

# signoff exception distribution from cached fallbacks
ws = wb["Finance Signoff — LIVE"]
w("SIGNOFF cached exception H and priority I and reviewed L")
exc = Counter()
pri = Counter()
dept = Counter()
reviewed = Counter()
for r in range(2, 1001):
    def fb(col):
        v = ws.cell(r, col).value
        f = formula_text(v)
        if f:
            return cached_fallback(f)
        return v
    h = fb(8)
    if h in (None, ""):
        continue
    exc[str(h)] += 1
    pri[str(fb(9))] += 1
    dept[str(fb(3))] += 1
    reviewed[str(ws.cell(r, 12).value)] += 1
w(f"exceptions {dict(exc)}")
w(f"priority {dict(pri)}")
w(f"dept {dict(dept)}")
w(f"reviewed raw {dict(reviewed)}")

# missing invoice status
ws = wb["Missing Invoice Control — LIVE"]
w("MISSING header rows 1-5")
for r in range(1, 6):
    vals = []
    for c in range(1, 12):
        v = ws.cell(r, c).value
        if v is not None:
            vals.append(f"{get_column_letter(c)}={str(v).replace(chr(10),' ')[:80]}")
    w(f"  r{r}: {vals}")
status = Counter()
for r in range(5, 1514):
    v = ws.cell(r, 9).value
    f = formula_text(v)
    if f and "COMPUTED_VALUE" in f:
        fb = cached_fallback(f)
        if fb not in (None, ""):
            status[str(fb)] += 1
    elif isinstance(v, str) and v:
        status[v] += 1
w(f"missing status {dict(status)}")

wb.close()

# Owner workbook real formula list is already included. Add payroll header and acceptance text via the loop.

OUT.write_text("\n".join(lines), encoding="utf-8")
print(f"wrote {OUT} bytes={OUT.stat().st_size} lines={len(lines)}")
