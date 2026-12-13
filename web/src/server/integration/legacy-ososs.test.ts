import ExcelJS from "exceljs";
import { expect, it } from "vitest";
import { REQUIRED_HEADERS } from "@/lib/import-headers";
import { previewLegacyOsossFinanceWorkbook } from "./legacy-ososs";

it("previews the original department sheets without importing calculated results or losing blank versus zero", async () => {
  const workbook = new ExcelJS.Workbook();
  workbook.addWorksheet("START HERE — Finance").addRow(["Instructions only"]);
  for (const [name, invoice] of [["Ossos Flowers Import — LIVE", "F-1"], ["Ossos Events Import — LIVE", "E-1"]]) {
    const sheet = workbook.addWorksheet(name);
    sheet.addRow([...REQUIRED_HEADERS, "Calculated GP (Auto)"]);
    sheet.addRow([invoice, "L-1", new Date("2026-12-05T00:00:00Z"), null, null, null, 0, null, null, "C-1", 9999]);
    if (invoice === "F-1") sheet.addRow([invoice, "L-2", new Date("2026-12-05T00:00:00Z"), null, null, null, 12, null, null, "C-2", 9999]);
  }
  const buffer = Buffer.from(await workbook.xlsx.writeBuffer());
  const preview = await previewLegacyOsossFinanceWorkbook(buffer);
  expect(preview.departments.Flowers.rows).toHaveLength(2);
  expect(preview.departments.Flowers.duplicateInvoiceNumbers).toEqual(["F-1"]);
  expect(preview.departments.Flowers.rows[0].payload.amount).toBe("0");
  expect(preview.departments.Flowers.rows[0].payload.materialPackagingCost).toBeNull();
  expect(preview.departments.Flowers.rows[0].payload).not.toHaveProperty("calculatedGp");
  expect(preview.departments.Events.rows).toHaveLength(1);
  expect(preview.sourceSha256).toMatch(/^[a-f0-9]{64}$/);
});
