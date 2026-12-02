import openpyxl
from pathlib import Path

p = Path(
    r"c:\Users\Abdallah\Downloads\flower\data\01 Master — Owner & Finance-20261129T172433Z-1-001\01 Master — Owner & Finance\P&L — Finance Operations — LIVE.xlsx"
)
wb = openpyxl.load_workbook(p, data_only=False)
ws = wb["Finance Signoff — LIVE"]
out = Path(r"c:\Users\Abdallah\Downloads\flower\plu\audit-raw\LONG_FORMULAS.txt")
chunks = []
for addr in ["A2", "J2", "M2", "N2"]:
    v = ws[addr].value
    text = v if isinstance(v, str) else v.text
    chunks.append(f"===== {addr} len={len(text)} amps={text.count(chr(38))}")
    chunks.append(text)
    chunks.append("")
wb.close()
out.write_text("\n".join(chunks), encoding="utf-8")
print(out, out.stat().st_size)
