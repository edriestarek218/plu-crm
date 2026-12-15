import { integrationSession } from "@/server/integration/tokens";
import { matchCustomerReference } from "@/server/sales/operations";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const session = await integrationSession(request);
  if (!session?.organizationId) return Response.json({ error: "Unauthorized" }, { status: 401 });
  const url = new URL(request.url);
  const result = await matchCustomerReference(session, {
    externalSource: url.searchParams.get("externalSource") ?? undefined,
    externalId: url.searchParams.get("externalId") ?? undefined,
    displayName: url.searchParams.get("displayName") ?? undefined,
  });
  if (!result.ok) return Response.json({ error: result.error }, { status: result.error === "Forbidden" ? 403 : 400 });
  return Response.json({ state: result.state, customerId: result.customerId });
}
