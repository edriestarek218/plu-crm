import { describe, expect, it } from "vitest";
import { presentOperationalColumns } from "./invoice-columns";

const amount = {
  id: "1",
  key: "amount",
  label: "Amount due",
  sourceKind: "imported",
  dataType: "decimal",
  sortOrder: 20,
  hidden: false,
  archived: false,
};

describe("operational column presentation", () => {
  it("uses catalog order, includes a configurable column, and skips hidden, archived, and unreadable fields", () => {
    const columns = presentOperationalColumns(
      [
        amount,
        {
          id: "2",
          key: "note_text",
          label: "Note",
          labelAr: "ملاحظة",
          sourceKind: "manual",
          dataType: "text",
          sortOrder: 5,
          hidden: false,
          archived: false,
          permissions: [{ roleCode: "owner", canRead: true, canWrite: true }],
        },
        {
          id: "3",
          key: "lead_id",
          label: "Lead",
          sourceKind: "imported",
          dataType: "text",
          sortOrder: 10,
          hidden: true,
          archived: false,
        },
        {
          id: "4",
          key: "invoice_number",
          label: "Invoice",
          sourceKind: "imported",
          dataType: "text",
          sortOrder: 30,
          hidden: false,
          archived: true,
        },
        {
          id: "5",
          key: "secret",
          label: "Secret",
          sourceKind: "manual",
          dataType: "text",
          sortOrder: 6,
          hidden: false,
          archived: false,
          permissions: [{ roleCode: "owner", canRead: true, canWrite: true }],
        },
      ],
      ["finance"],
    );
    expect(columns.map((column) => column.label)).toEqual(["Amount due"]);
    expect(columns[0]?.storage).toBe("ledger");
    expect(columns[0]?.editable).toBe(false);
  });

  it("shows a readable manual column before the ledger column and keeps its key", () => {
    const columns = presentOperationalColumns(
      [
        amount,
        {
          id: "2",
          key: "note_text",
          label: "Note",
          labelAr: "ملاحظة",
          sourceKind: "manual",
          dataType: "text",
          sortOrder: 5,
          hidden: false,
          archived: false,
          required: true,
          permissions: [
            { roleCode: "owner", canRead: true, canWrite: true },
            { roleCode: "finance", canRead: true, canWrite: false },
          ],
        },
      ],
      ["finance"],
      { arabic: true },
    );
    expect(columns.map((column) => column.label)).toEqual(["ملاحظة", "Amount due"]);
    expect(columns[0]).toMatchObject({ fieldKey: "note_text", storage: "value", editable: false, required: true });
  });
});
