import { NextResponse } from "next/server";
import { csvCell } from "@/lib/format";
import { getSession } from "@/server/auth";
import { exchangeJobDetail } from "@/server/exchange/service";

export async function GET(_request: Request, context: { params: Promise<{ id: string }> }) {
  const session = await getSession();
  if (!session) return new NextResponse("Forbidden", { status: 403 });
  const { id } = await context.params;
  const detail = await exchangeJobDetail(session, id);
  if (!detail) return new NextResponse("Forbidden", { status: 403 });
  const lines = ["row,reason", ...detail.job.errors.map((error) => `${error.row},${csvCell(error.reason)}`)];
  return new NextResponse(lines.join("\n"), {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": "attachment; filename=\"import-errors.csv\"",
    },
  });
}
