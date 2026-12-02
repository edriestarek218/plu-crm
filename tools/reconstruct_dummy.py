import openpyxl
from pathlib import Path


def excel_concat(s: str, i: int):
    parts = []
    while i < len(s) and s[i] == '"':
        i += 1
        buf = []
        while i < len(s):
            if s[i] == '"':
                if i + 1 < len(s) and s[i + 1] == '"':
                    buf.append('"')
                    i += 2
                else:
                    i += 1
                    break
            else:
                buf.append(s[i])
                i += 1
        parts.append("".join(buf))
        if i < len(s) and s[i] == "&":
            i += 1
            continue
        break
    return "".join(parts), i


p = Path(
    r"c:\Users\Abdallah\Downloads\flower\data\01 Master — Owner & Finance-20261129T172433Z-1-001\01 Master — Owner & Finance\P&L — Finance Operations — LIVE.xlsx"
)
wb = openpyxl.load_workbook(p, data_only=False)
out = []
for title in wb.sheetnames:
    ws = wb[title]
    for row in ws.iter_rows():
        for cell in row:
            v = cell.value
            text = v if isinstance(v, str) else getattr(v, "text", None)
            if not isinstance(text, str) or "DUMMYFUNCTION" not in text:
                continue
            if "COMPUTED_VALUE" in text:
                continue
            idx = text.find("DUMMYFUNCTION(")
            i = idx + len("DUMMYFUNCTION(")
            rebuilt, j = excel_concat(text, i)
            out.append(f"===== {title}!{cell.coordinate}")
            out.append(rebuilt)
            out.append("")
wb.close()
dest = Path(r"c:\Users\Abdallah\Downloads\flower\plu\audit-raw\REBUILT_GOOGLE_FORMULAS.txt")
dest.write_text("\n".join(out), encoding="utf-8")
print(dest, dest.stat().st_size, "blocks", len(out) // 3)
