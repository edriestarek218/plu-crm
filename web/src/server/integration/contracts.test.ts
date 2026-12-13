import { expect, it } from "vitest";
import { crmOrderReferenceRequest, erpOrderEvent } from "./contracts";

it("keeps CRM order references distinct from verified ERP events", () => {
  expect(crmOrderReferenceRequest.safeParse({ sourceSystem: "any-erp", externalOrderId: "O-1", orderStatus: "requested" }).success).toBe(true);
  expect(crmOrderReferenceRequest.safeParse({ sourceSystem: "any-erp", externalOrderId: "O-1", orderStatus: "confirmed" }).success).toBe(false);
  expect(crmOrderReferenceRequest.safeParse({ sourceSystem: "any-erp", externalOrderId: "O-1", authoritative: true }).success).toBe(false);
  expect(erpOrderEvent.safeParse({
    sourceSystem: "any-erp", externalOrderId: "O-1", sourceVersion: "2", eventId: "E-2",
    occurredAt: "2026-12-05T12:00:00Z", status: "confirmed", authorizedValue: "100.0000",
  }).success).toBe(true);
  expect(erpOrderEvent.safeParse({
    sourceSystem: "any-erp", externalOrderId: "O-1", sourceVersion: "2", eventId: "E-2",
    occurredAt: "2026-12-05T12:00:00Z", status: "confirmed", authorizedValue: "100.00001",
  }).success).toBe(false);
});
