import ExcelJS from "exceljs";
import { describe, expect, it } from "vitest";
import { csvCell } from "./format";
import {
  normalizePercentageInput,
  percentageFromExcelValue,
  percentagePointsToCsv,
  percentagePointsToExcelFraction,
} from "./percentage";

const samples = ["0", "12.5", "70", "100", "120", "-5"] as const;

describe("percentage contract", () => {
  it("keeps typed points and a percent sign as the same points", () => {
    for (const sample of samples) {
      const plain = normalizePercentageInput(sample);
      const marked = normalizePercentageInput(`${sample}%`);
      expect(plain.ok && marked.ok && plain.points === marked.points).toBe(true);
    }
  });

  it("does not treat the fraction 0.125 as 12.5 points", () => {
    const fraction = normalizePercentageInput("0.125");
    const points = normalizePercentageInput("12.5%");
    expect(fraction.ok && fraction.points).toBe("0.125");
    expect(points.ok && points.points).toBe("12.5");
    expect(fraction.ok && points.ok && fraction.points === points.points).toBe(false);
  });

  it("leaves a missing percentage blank", () => {
    expect(percentagePointsToCsv("")).toBe("");
    expect(percentagePointsToCsv(null)).toBe("");
  });

  it("round-trips points through CSV text and an Excel percentage format", async () => {
    const workbook = new ExcelJS.Workbook();
    const sheet = workbook.addWorksheet("Rates");
    sheet.getCell("A1").value = "Rate";
    const values = [0, 0.125, 0.7, 1, 1.2, -0.05];
    values.forEach((value, index) => {
      const cell = sheet.getCell(index + 2, 1);
      cell.value = value;
      cell.numFmt = "0.00%";
    });
    sheet.getCell("B2").value = 0.125;
    const loaded = new ExcelJS.Workbook();
    await loaded.xlsx.load(Buffer.from(await workbook.xlsx.writeBuffer()) as unknown as Parameters<ExcelJS.Workbook["xlsx"]["load"]>[0]);
    const rates = loaded.getWorksheet("Rates");
    const expected = ["0", "12.5", "70", "100", "120", "-5"];
    expected.forEach((points, index) => {
      const cell = rates?.getCell(index + 2, 1);
      expect(percentageFromExcelValue(cell?.value, cell?.numFmt)).toBe(points);
      expect(percentagePointsToCsv(points)).toBe(`${points}%`);
      expect(percentagePointsToExcelFraction(points)).toBe(String(values[index]));
    });
    const plain = rates?.getCell("B2");
    expect(percentageFromExcelValue(plain?.value, plain?.numFmt)).toBe("0.125");
  });

  it("imports CSV export text, including a guarded negative, back to the same points", () => {
    for (const sample of samples) {
      const exported = percentagePointsToCsv(sample);
      const cell = csvCell(exported).slice(1, -1).replaceAll('""', '"');
      const parsed = normalizePercentageInput(cell);
      expect(parsed.ok && parsed.points).toBe(sample);
    }
    expect(normalizePercentageInput("").ok).toBe(false);
  });
});