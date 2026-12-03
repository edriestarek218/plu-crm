import { NextResponse, type NextRequest } from "next/server";

export function proxy(request: NextRequest) {
  const started = Date.now();
  const response = NextResponse.next();
  const path = request.nextUrl.pathname;
  response.headers.set("x-plu-request", "1");
  console.log(JSON.stringify({
    at: new Date().toISOString(),
    method: request.method,
    path,
    ms: Date.now() - started,
  }));
  return response;
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico).*)"],
};
