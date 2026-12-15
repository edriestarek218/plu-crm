import { NextResponse } from "next/server";
import { getSession } from "@/server/auth";
import { calendarItems, toIcs } from "@/server/crm/calendar";

export async function GET(request: Request) {
  const session = await getSession();
  if (!session) return new NextResponse("Forbidden", { status: 403 });
  const url = new URL(request.url);
  const month = url.searchParams.get("month") ?? "";
  if (!/^\d{4}-\d{2}$/.test(month)) return new NextResponse("Choose a month as YYYY-MM.", { status: 400 });
  const [year, value] = month.split("-").map(Number);
  const next = new Date(Date.UTC(year, value, 1)).toISOString().slice(0, 10);
  const items = await calendarItems(session, `${month}-01`, next);
  if (!items) return new NextResponse("Forbidden", { status: 403 });
  return new NextResponse(toIcs(items, url.origin), {
    headers: {
      "Content-Type": "text/calendar; charset=utf-8",
      "Content-Disposition": `attachment; filename="plu-${month}.ics"`,
      "Cache-Control": "private, no-store",
    },
  });
}
