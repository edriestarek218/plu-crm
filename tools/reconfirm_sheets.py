"""Read-only sheet and formula reconfirmation. Prints headers and formulas, not cached values."""

from pathlib import Path

import openpyxl

BASE = Path(r"c:\Users\Abdallah\Downloads\flower\data\01 Master — Owner & Finance-20261129T172433Z-1-001\01 Master — Owner & Finance")
FILES = [
    "P&L — Finance Operations — LIVE.xlsx",
    "P&L — Owner Finance & Payroll — LIVE.xlsx",
]


def main() -> None:
    for name in FILES:
        path = BASE / name
        workbook = openpyxl.load_workbook(path, data_only=False)
        print(f"FILE\t{name}\texists\tsheets={len(workbook.worksheets)}")
        print(f"DEFINED_NAMES\t{len(list(workbook.defined_names.keys()))}")
        for sheet in workbook.worksheets:
            headers = []
            for cell in sheet[1]:
                if cell.value is not None:
                    headers.append(f"{cell.coordinate}={cell.value}")
            print(f"SHEET\t{sheet.title}\t{sheet.sheet_state}\tdims={sheet.dimensions}")
            print("HEADERS\t" + " | ".join(str(item) for item in headers))
            validations = getattr(sheet, "data_validations", None)
            if validations is not None:
                for rule in validations.dataValidation:
                    print(f"VALIDATION\t{sheet.title}\t{rule.sqref}\t{rule.type}\t{rule.formula1}")
            formula_cells = 0
            for row in sheet.iter_rows(max_row=3):
                for cell in row:
                    value = cell.value
                    if isinstance(value, str) and value.startswith("="):
                        formula_cells += 1
                        text = value.replace("\n", " ")
                        if len(text) > 700:
                            text = text[:700] + "..."
                        print(f"FORMULA\t{sheet.title}\t{cell.coordinate}\t{text}")
            extra = 0
            for row in sheet.iter_rows(min_row=4):
                for cell in row:
                    if isinstance(cell.value, str) and cell.value.startswith("="):
                        extra += 1
            print(f"FORMULA_ROWS_BELOW_3\t{sheet.title}\t{extra}")
        workbook.close()


if __name__ == "__main__":
    main()
