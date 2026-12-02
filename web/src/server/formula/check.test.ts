import { describe, expect, it } from "vitest";
import { PUBLISHED_EXPRESSIONS } from "./engine";
import { validateExpression } from "./check";

const types = {
  amount: "decimal",
  material_packaging_cost: "decimal",
  actual_delivery_expense: "decimal",
  other_direct_expenses: "decimal",
  invoice_number: "text",
  lead_id: "text",
  department: "text",
  duplicate_count: "integer",
  calculated_gp: "decimal",
  rate: "percentage",
  fee: "percentage",
  note_text: "text",
};

describe("percentage formula scales", () => {
  it("keeps the published invoice equations valid", () => {
    expect(validateExpression(PUBLISHED_EXPRESSIONS["EQ-FIN-DUP-001"], types, "integer").ok).toBe(true);
    expect(validateExpression(PUBLISHED_EXPRESSIONS["EQ-FIN-GP-001"], types, "decimal").ok).toBe(true);
    expect(validateExpression(PUBLISHED_EXPRESSIONS["EQ-FIN-STATUS-001"], types, "text").ok).toBe(true);
  });

  it("stores points, converts a fraction back with 100, and rejects a bare fraction", () => {
    expect(validateExpression("if rate is blank then blank else rate", types, "percentage").ok).toBe(true);
    expect(validateExpression("percent(rate) * 100", types, "percentage").ok).toBe(true);
    expect(validateExpression("round(percent(rate) * 100, 2)", types, "percentage").ok).toBe(true);
    expect(validateExpression("rate + fee", types, "percentage").ok).toBe(true);
    const fraction = validateExpression("percent(rate)", types, "percentage");
    expect(fraction.ok).toBe(false);
    if (!fraction.ok) expect(fraction.error).toMatch(/fraction/);
  });

  it("requires percent() before a percentage multiplies an amount", () => {
    expect(validateExpression("amount * percent(rate)", types, "decimal").ok).toBe(true);
    const raw = validateExpression("amount * rate", types, "decimal");
    expect(raw.ok).toBe(false);
    if (!raw.ok) expect(raw.error).toMatch(/12\.5 points/);
    const stored = validateExpression("amount * percent(rate)", types, "percentage");
    expect(stored.ok).toBe(false);
    const twice = validateExpression("percent(percent(rate))", types, "decimal");
    expect(twice.ok).toBe(false);
    if (!twice.ok) expect(twice.error).toMatch(/already applied/);
  });
});
