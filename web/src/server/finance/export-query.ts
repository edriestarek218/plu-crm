import type { NextRequest } from "next/server";

export function invoiceListQueryFromRequest(request: NextRequest) {
  const params = request.nextUrl.searchParams;
  return {
    q: params.get("q") ?? undefined,
    department: params.get("department") ?? undefined,
    status: params.get("status") ?? undefined,
    sort: params.get("sort") ?? undefined,
    dir: params.get("dir") ?? undefined,
  };
}

export function normalizeInvoiceRef(value: string | null | undefined) {
  return String(value ?? "")
    .trim()
    .replace(/^#/, "")
    .toUpperCase();
}
