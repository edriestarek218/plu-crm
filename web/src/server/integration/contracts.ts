import { z } from "zod";

const sourceId = z.string().trim().min(1).max(160);
const optionalText = z.string().trim().max(500).optional();

/** A human CRM request can record a reference, never certify an ERP result. */
export const crmOrderReferenceRequest = z.object({
  sourceSystem: sourceId,
  externalOrderId: sourceId,
  department: optionalText,
  customerId: optionalText,
  confirmCustomerId: optionalText,
  externalCustomerSource: optionalText,
  externalCustomerId: optionalText,
  customerName: optionalText,
  leadId: optionalText,
  orderDate: optionalText,
  authorizedValue: optionalText,
  orderStatus: z.literal("requested").optional(),
  executionStatus: optionalText,
  invoiceReference: optionalText,
  sourceVersion: optionalText,
  expectedVersion: z.number().int().nonnegative().optional(),
  correlationId: optionalText,
  authoritative: z.literal(false).optional(),
});

/** Future adapters must produce this verified envelope before an ERP status is accepted. */
export const erpOrderEvent = z.object({
  sourceSystem: sourceId,
  externalOrderId: sourceId,
  sourceVersion: sourceId,
  eventId: sourceId,
  occurredAt: z.iso.datetime({ offset: true }),
  status: z.enum(["acknowledged", "confirmed", "cancelled"]),
  customerExternalId: optionalText,
  invoiceReference: optionalText,
  executionStatus: optionalText,
  authorizedValue: z.string().regex(/^-?\d+(\.\d{1,4})?$/).optional(),
});

export type ErpOrderEvent = z.infer<typeof erpOrderEvent>;

/** No adapter is configured today; the boundary is provider independent. */
export interface ErpEventAdapter {
  readonly sourceSystem: string;
  verifyAndDecode(payload: Uint8Array, headers: Headers): Promise<ErpOrderEvent[]>;
}
