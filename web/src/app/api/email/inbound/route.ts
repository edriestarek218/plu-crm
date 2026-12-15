import { inboundSecretValid, receiveInboundEmail, type InboundEmail } from "@/server/crm/email";

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  if (!inboundSecretValid(request.headers.get("x-plu-inbound-secret"))) return new Response("Forbidden", { status: 401 });
  let payload: InboundEmail;
  try {
    payload = await request.json();
  } catch {
    return new Response("Invalid JSON", { status: 400 });
  }
  if (!payload || typeof payload !== "object") return new Response("Invalid JSON", { status: 400 });
  try {
    const result = await receiveInboundEmail(payload);
    if (!result.ok) return Response.json({ error: result.error }, { status: 422 });
    return Response.json({ stored: result.stored, id: result.id });
  } catch (error) {
    const cause = error instanceof Error && "cause" in error ? error.cause : error;
    const database = cause && typeof cause === "object" ? cause as { code?: string } : null;
    console.error(JSON.stringify({ at: new Date().toISOString(), webhook: "email", code: database?.code ?? "unknown" }));
    return new Response("Webhook error", { status: 500 });
  }
}
