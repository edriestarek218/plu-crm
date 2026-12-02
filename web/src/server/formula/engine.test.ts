import { describe, expect, it } from "vitest";
import { PUBLISHED_EXPRESSIONS, calculateRows, canonical, detectCycle, rowFromRecord } from "./engine";
import { evaluate } from "./eval";
import { parseFormula } from "./parser";

const version = "00000000-0000-0000-0000-000000000001";

function formulas() {
  return [
    {
      key: "EQ-FIN-DUP-001",
      outputFieldKey: "duplicate_count",
      expression: PUBLISHED_EXPRESSIONS["EQ-FIN-DUP-001"],
      versionId: version,
    },
    {
      key: "EQ-FIN-GP-001",
      outputFieldKey: "calculated_gp",
      expression: PUBLISHED_EXPRESSIONS["EQ-FIN-GP-001"],
      versionId: version,
    },
    {
      key: "EQ-FIN-STATUS-001",
      outputFieldKey: "exception_status",
      expression: PUBLISHED_EXPRESSIONS["EQ-FIN-STATUS-001"],
      versionId: version,
    },
  ];
}

function base(overrides: Record<string, string | null> = {}) {
  return {
    department: "Flowers",
    invoice_number: "#INV-SAMPLE-100",
    lead_id: "FL-SAMPLE-01",
    amount: "1000",
    material_packaging_cost: "400",
    actual_delivery_expense: "50",
    other_direct_expenses: "0",
    ...overrides,
  };
}

describe("invoice formulas", () => {
  it("calculates a ready invoice without rounding", () => {
    const [row] = calculateRows(formulas(), [base()]);
    expect(row.find((item) => item.fieldKey === "duplicate_count")?.numeric).toBe("1.0000");
    expect(row.find((item) => item.fieldKey === "calculated_gp")?.numeric).toBe("550.0000");
    expect(row.find((item) => item.fieldKey === "exception_status")?.text).toBe("READY");
  });

  it("keeps a blank delivery cost blank instead of zero", () => {
    const [row] = calculateRows(formulas(), [base({ actual_delivery_expense: null })]);
    expect(row.find((item) => item.fieldKey === "calculated_gp")?.numeric).toBeNull();
    expect(row.find((item) => item.fieldKey === "calculated_gp")?.text).toBeNull();
    expect(row.find((item) => item.fieldKey === "exception_status")?.text).toBe("INCOMPLETE DIRECT COSTS");
  });

  it("subtracts a zero delivery cost", () => {
    const [row] = calculateRows(formulas(), [base({ actual_delivery_expense: "0", other_direct_expenses: "0" })]);
    expect(row.find((item) => item.fieldKey === "calculated_gp")?.numeric).toBe("600.0000");
  });

  it("marks both copies of a duplicate, even when one lead is blank and GP is negative", () => {
    const rows = calculateRows(formulas(), [
      base({
        invoice_number: "#INV-SAMPLE-300",
        lead_id: "FL-SAMPLE-02",
        amount: "100",
        material_packaging_cost: "150",
        actual_delivery_expense: "20",
        other_direct_expenses: "0",
      }),
      base({
        invoice_number: "#INV-SAMPLE-300",
        lead_id: null,
        amount: "100",
        material_packaging_cost: "10",
        actual_delivery_expense: "0",
        other_direct_expenses: "0",
      }),
    ]);
    expect(rows.map((row) => row.find((item) => item.fieldKey === "exception_status")?.text)).toEqual([
      "DUPLICATE INVOICE",
      "DUPLICATE INVOICE",
    ]);
    expect(rows[0].find((item) => item.fieldKey === "calculated_gp")?.numeric).toBe("-70.0000");
  });

  it("does not treat the same invoice in Events as a Flowers duplicate", () => {
    const rows = calculateRows(formulas(), [
      base(),
      base({ department: "Events", lead_id: "EV-SAMPLE-01", amount: "9000", material_packaging_cost: "4000", actual_delivery_expense: "0" }),
    ]);
    expect(rows.map((row) => row.find((item) => item.fieldKey === "duplicate_count")?.numeric)).toEqual([
      "1.0000",
      "1.0000",
    ]);
  });

  it("matches the exact decimal behind an Excel binary residue", () => {
    const [row] = calculateRows(formulas(), [
      base({
        amount: "7676.8",
        material_packaging_cost: "1473.708",
        actual_delivery_expense: "420",
        other_direct_expenses: "0",
      }),
    ]);
    expect(row.find((item) => item.fieldKey === "calculated_gp")?.numeric).toBe("5783.0920");
  });

  it("labels a missing lead before a negative GP", () => {
    const [row] = calculateRows(formulas(), [
      base({ lead_id: null, amount: "100", material_packaging_cost: "150", actual_delivery_expense: "0" }),
    ]);
    expect(row.find((item) => item.fieldKey === "exception_status")?.text).toBe("MISSING LEAD ID");
  });

  it("rejects a cycle", () => {
    const cycle = detectCycle([
      { outputFieldKey: "duplicate_count", expression: "if exception_status is blank then 0 else 1" },
      { outputFieldKey: "exception_status", expression: 'if duplicate_count > 1 then "DUPLICATE INVOICE" else "READY"' },
    ]);
    expect(cycle).toBeTruthy();
  });

  it("does not coerce a missing amount to zero inside the evaluator", () => {
    const row = rowFromRecord(base({ amount: null }));
    const value = evaluate(parseFormula("if amount is blank then blank else amount - 1"), row, [row]);
    expect(canonical(value)).toBe("blank");
  });

  it("keeps a missing amount different from zero", () => {
    const missing = rowFromRecord(base({ amount: null }));
    const zero = rowFromRecord(base({ amount: "0" }));
    const expression = 'if amount is blank then "missing" else if amount = 0 then "zero" else "value"';
    expect(canonical(evaluate(parseFormula(expression), missing, [missing]))).toBe("missing");
    expect(canonical(evaluate(parseFormula(expression), zero, [zero]))).toBe("zero");
  });

  it("multiplies, divides, rounds, and converts percentage points", () => {
    const row = rowFromRecord({ amount: "200", rate: "12.5" }, { amount: "decimal", rate: "percentage" });
    expect(canonical(evaluate(parseFormula("amount * percent(rate)"), row, [row]))).toBe("25");
    expect(canonical(evaluate(parseFormula("round(amount / 3, 4)"), row, [row]))).toBe("66.6667");
    expect(canonical(evaluate(parseFormula("min(rate, 10)"), row, [row]))).toBe("10");
    expect(canonical(evaluate(parseFormula("max(rate, 10)"), row, [row]))).toBe("12.5");
    expect(() => evaluate(parseFormula("amount / 0"), row, [row])).toThrow(/Division by zero/);
  });

  it("does not turn a blank percentage into zero", () => {
    const row = rowFromRecord({ amount: "200", rate: null }, { amount: "decimal", rate: "percentage" });
    const value = evaluate(parseFormula("if rate is blank then blank else amount * percent(rate)"), row, [row]);
    expect(canonical(value)).toBe("blank");
  });

  it("sums matching rows and skips blanks", () => {
    const rows = [
      { department: "Flowers", amount: "10" },
      { department: "Flowers", amount: null },
      { department: "Events", amount: "5" },
    ].map((record) => rowFromRecord(record, { amount: "decimal", department: "text" }));
    expect(canonical(evaluate(parseFormula("sum_where(amount, department)"), rows[0], rows))).toBe("10");
    expect(canonical(evaluate(parseFormula("sum_where(amount, department)"), rows[2], rows))).toBe("5");
  });
});
