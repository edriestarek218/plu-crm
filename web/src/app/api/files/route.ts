import { getSession } from "@/server/auth";
import { maxFileBytes, uploadFile } from "@/server/files";

export const dynamic = "force-dynamic";

/** Only same-site relative paths, so the form cannot redirect elsewhere. */
function backTo(raw: FormDataEntryValue | null, message: { error?: string; saved?: boolean }) {
  const path = typeof raw === "string" && /^\/(?![/\\])/.test(raw) ? raw : "/files";
  const join = path.includes("?") ? "&" : "?";
  const query = message.error ? `error=${encodeURIComponent(message.error)}` : "saved=1";
  return new Response(null, { status: 303, headers: { Location: `${path}${join}${query}` } });
}

// A route handler rather than a server action: actions cap request bodies at 1 MB.
export async function POST(request: Request) {
  const session = await getSession();
  if (!session) return new Response("Unauthorized", { status: 401 });
  // The same origin check server actions apply, on top of the SameSite=Lax session cookie.
  const origin = request.headers.get("origin");
  const host = request.headers.get("x-forwarded-host") ?? request.headers.get("host");
  if (origin && (!host || !URL.canParse(origin) || new URL(origin).host !== host)) return new Response("Forbidden", { status: 403 });
  if (Number(request.headers.get("content-length") ?? 0) > maxFileBytes() + 1024 * 1024) return new Response("The file is too large.", { status: 413 });
  const form = await request.formData();
  const file = form.get("file");
  if (!(file instanceof File)) return backTo(form.get("return"), { error: "Choose a file." });
  const result = await uploadFile(session, {
    folderId: String(form.get("folderId") ?? ""),
    file,
    customerId: String(form.get("customerId") ?? "") || undefined,
    leadId: String(form.get("leadId") ?? "") || undefined,
  });
  return backTo(form.get("return"), result.ok ? { saved: true } : { error: result.error });
}
