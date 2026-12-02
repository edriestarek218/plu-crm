import { sql } from "@/server/db";

export async function GET() {
  const started = Date.now();
  try {
    await sql`select 1 as ok`;
    return Response.json({ status: "ok", databaseMs: Date.now() - started });
  } catch {
    return Response.json({ status: "unavailable" }, { status: 503 });
  }
}
