import { integrationSession } from "@/server/integration/tokens";
import { crmOrderReferenceRequest } from "@/server/integration/contracts";
import { recordExternalOrder } from "@/server/sales/operations";

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  const session = await integrationSession(request);
  if (!session?.organizationId) return Response.json({ error: "Unauthorized" }, { status: 401 });
  const parsed = crmOrderReferenceRequest.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return Response.json({ error: "Send a valid requested order reference. ERP confirmation requires a verified provider adapter." }, { status: 400 });
  const body = parsed.data;
  const result = await recordExternalOrder(session, {
    sourceSystem: body.sourceSystem,
    externalOrderId: body.externalOrderId,
    department: body.department,
    customerId: body.customerId,
    confirmCustomerId: body.confirmCustomerId,
    externalCustomerSource: body.externalCustomerSource,
    externalCustomerId: body.externalCustomerId,
    customerName: body.customerName,
    leadId: body.leadId,
    orderDate: body.orderDate,
    authorizedValue: body.authorizedValue,
    orderStatus: "requested",
    executionStatus: body.executionStatus,
    invoiceReference: body.invoiceReference,
    sourceVersion: body.sourceVersion,
    authoritative: false,
    expectedVersion: body.expectedVersion,
    idempotencyKey: request.headers.get("Idempotency-Key") ?? undefined,
    correlationId: body.correlationId,
  });
  if (!result.ok) return Response.json({ error: result.error }, { status: result.error === "Forbidden" ? 403 : 409 });
  return Response.json({ id: result.id, replayed: result.replayed }, { status: result.replayed ? 200 : 201 });
}
