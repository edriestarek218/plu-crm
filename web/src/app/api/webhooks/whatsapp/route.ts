import { receiveWhatsAppWebhook, verifySignature, verifySubscription, type WhatsAppWebhook } from "@/server/crm/whatsapp";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const url = new URL(request.url);
  if (!verifySubscription(url.searchParams.get("hub.mode"), url.searchParams.get("hub.verify_token"))) {
    return new Response("Forbidden", { status: 403 });
  }
  return new Response(url.searchParams.get("hub.challenge") ?? "", { headers: { "Content-Type": "text/plain" } });
}

export async function POST(request: Request) {
  const raw = Buffer.from(await request.arrayBuffer());
  if (!verifySignature(raw, request.headers.get("x-hub-signature-256"))) return new Response("Invalid signature", { status: 401 });
  let payload: WhatsAppWebhook;
  try {
    payload = JSON.parse(raw.toString("utf8"));
  } catch {
    return new Response("Invalid JSON", { status: 400 });
  }
  if (payload.object !== "whatsapp_business_account") return Response.json({ ignored: true });
  try {
    return Response.json(await receiveWhatsAppWebhook(payload));
  } catch (error) {
    const cause = error instanceof Error && "cause" in error ? error.cause : error;
    const database = cause && typeof cause === "object" ? cause as { code?: string; constraint_name?: string } : null;
    console.error(JSON.stringify({ at: new Date().toISOString(), webhook: "whatsapp", code: database?.code ?? "unknown", constraint: database?.constraint_name ?? "unknown" }));
    return new Response("Webhook error", { status: 500 });
  }
}
