import { getSession } from "@/server/auth";
import { eventVisible } from "@/server/finance/controls";
import { changesSince } from "@/server/ops/changes";
import { withTenant } from "@/server/tenant";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const session = await getSession();
  if (!session?.organizationId) return new Response("Unauthorized", { status: 401 });
  const encoder = new TextEncoder();
  let cursor = new Date(Date.now() - 1000);
  const stream = new ReadableStream({
    start(controller) {
      const timer = setInterval(() => {
        void getSession().then((current) => {
          if (!current?.organizationId || current.sessionId !== session.sessionId) {
            close();
            return;
          }
          return withTenant(current, () => changesSince(cursor)).then((rows) => {
            for (const row of rows.filter((item) => eventVisible(current.grants, item.entityType))) {
              cursor = row.createdAt;
              controller.enqueue(encoder.encode(`data: ${JSON.stringify({ entityType: row.entityType, recordId: row.recordId, changeType: row.changeType, recordVersion: row.recordVersion, at: row.createdAt.toISOString() })}\n\n`));
            }
          });
        }).catch(() => undefined);
      }, 15000);
      const close = () => {
        clearInterval(timer);
        controller.close();
      };
      request.signal.addEventListener("abort", close);
    },
  });
  return new Response(stream, {
    headers: {
      "Content-Type": "text/event-stream",
      "Cache-Control": "no-cache, no-store",
      Connection: "keep-alive",
    },
  });
}
