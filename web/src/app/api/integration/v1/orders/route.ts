import { getSession } from "@/server/auth";
import { recordExternalOrder } from "@/server/sales/operations";

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  const session = await getSession();
  if (!session?.organizationId) return Response.json({ error: "Unauthorized" }, { status: 401 });
  const body = await request.json().catch(() => null) as Record<string, unknown> | null;
  if (!body) return Response.json({ error: "Send a JSON order reference." }, { status: 400 });
  const result = await recordExternalOrder(session, {
    sourceSystem: String(body.sourceSystem ?? ""),
    externalOrderId: String(body.externalOrderId ?? ""),
    department: String(body.department ?? ""),
    customerId: typeof body.customerId === "string" ? body.customerId : undefined,
    confirmCustomerId: typeof body.confirmCustomerId === "string" ? body.confirmCustomerId : undefined,
    externalCustomerSource: typeof body.externalCustomerSource === "string" ? body.externalCustomerSource : undefined,
    externalCustomerId: typeof body.externalCustomerId === "string" ? body.externalCustomerId : undefined,
    customerName: typeof body.customerName === "string" ? body.customerName : undefined,
    leadId: typeof body.leadId === "string" ? body.leadId : undefined,
    orderDate: typeof body.orderDate === "string" ? body.orderDate : undefined,
    authorizedValue: typeof body.authorizedValue === "string" ? body.authorizedValue : undefined,
    orderStatus: typeof body.orderStatus === "string" ? body.orderStatus : undefined,
    executionStatus: typeof body.executionStatus === "string" ? body.executionStatus : undefined,
    invoiceReference: typeof body.invoiceReference === "string" ? body.invoiceReference : undefined,
    sourceVersion: typeof body.sourceVersion === "string" ? body.sourceVersion : undefined,
    authoritative: body.authoritative === true,
    expectedVersion: typeof body.expectedVersion === "number" ? body.expectedVersion : undefined,
    idempotencyKey: request.headers.get("Idempotency-Key") ?? undefined,
    correlationId: typeof body.correlationId === "string" ? body.correlationId : undefined,
  });
  if (!result.ok) return Response.json({ error: result.error }, { status: result.error === "Forbidden" ? 403 : 409 });
  return Response.json({ id: result.id, replayed: result.replayed }, { status: result.replayed ? 200 : 201 });
}
