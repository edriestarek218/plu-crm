import { describe, expect, it } from "vitest";
import { normalizeInvoiceRef } from "./export-query";

describe("normalizeInvoiceRef", () => {
  it("strips a leading hash and uppercases", () => {
    expect(normalizeInvoiceRef("#inv-100")).toBe("INV-100");
    expect(normalizeInvoiceRef("INV-100")).toBe("INV-100");
    expect(normalizeInvoiceRef("  #Inv-100  ")).toBe("INV-100");
  });
});
