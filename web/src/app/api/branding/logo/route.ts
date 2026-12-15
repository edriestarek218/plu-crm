import { createReadStream } from "node:fs";
import { Readable } from "node:stream";
import { logoForSession } from "@/server/admin/branding";
import { getSession } from "@/server/auth";

export const dynamic = "force-dynamic";

export async function GET() {
  const session = await getSession();
  if (!session) return new Response("Unauthorized", { status: 401 });
  const logo = await logoForSession(session);
  if (!logo) return new Response("Not found", { status: 404 });
  return new Response(Readable.toWeb(createReadStream(logo.path)) as ReadableStream, {
    headers: { "Content-Type": logo.contentType, "X-Content-Type-Options": "nosniff", "Cache-Control": "private, max-age=300" },
  });
}
