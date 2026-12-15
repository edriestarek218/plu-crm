import { createReadStream } from "node:fs";
import { Readable } from "node:stream";
import { getSession } from "@/server/auth";
import { attachmentDisposition, fileForDownload } from "@/server/files";

export const dynamic = "force-dynamic";

export async function GET(_request: Request, context: { params: Promise<{ id: string }> }) {
  const session = await getSession();
  if (!session) return new Response("Unauthorized", { status: 401 });
  const file = await fileForDownload(session, (await context.params).id);
  if (!file) return new Response("Not found", { status: 404 });
  return new Response(Readable.toWeb(createReadStream(file.path)) as ReadableStream, {
    headers: {
      "Content-Type": file.contentType,
      "Content-Length": String(file.size),
      "Content-Disposition": attachmentDisposition(file.name),
      "X-Content-Type-Options": "nosniff",
      "Cache-Control": "private, no-store",
    },
  });
}
