import { z } from "zod";
import { getSession } from "@/server/auth";
import { canExportInbox, makeInboxWorkbook } from "@/server/crm/inbox-excel";

export async function GET(request: Request) {
  const session = await getSession();
  if (!session || !canExportInbox(session)) return new Response("Forbidden", { status: 403 });
  const id = new URL(request.url).searchParams.get("conversation");
  if (id !== null && !z.uuid().safeParse(id).success) return new Response("Invalid conversation", { status: 400 });
  const result = await makeInboxWorkbook(session, id ?? undefined);
  if (result.status !== 200 || !result.bytes) return new Response(result.error, { status: result.status });
  return new Response(new Uint8Array(result.bytes), {
    headers: {
      "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "Content-Disposition": 'attachment; filename="plu-unified-inbox.xlsx"',
      "Cache-Control": "private, no-store",
    },
  });
}
