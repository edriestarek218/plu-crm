import { NextResponse } from "next/server";
import { getSession } from "@/server/auth";
import { exportDataset } from "@/server/exchange/service";

export async function GET(request: Request) {
  const session = await getSession();
  if (!session) return new NextResponse("Forbidden", { status: 403 });
  const url = new URL(request.url);
  const result = await exportDataset(session, {
    format: url.searchParams.get("format") === "xlsx" ? "xlsx" : "csv",
    department: url.searchParams.get("department") ?? "",
    from: url.searchParams.get("from") ?? "",
    to: url.searchParams.get("to") ?? "",
    profileId: url.searchParams.get("profileId") ?? "",
  });
  if (!result.ok) return new NextResponse(result.error, { status: result.error === "Forbidden" ? 403 : 400 });
  return new NextResponse(new Uint8Array(result.body), {
    headers: {
      "Content-Type": result.contentType,
      "Content-Disposition": `attachment; filename="${result.fileName}"`,
    },
  });
}
