"use server";

import { redirect } from "next/navigation";
import { getSession } from "@/server/auth";
import { reviewWhatsAppOrderRequest } from "@/server/crm/whatsapp-orders";

export async function reviewWhatsAppRequestAction(formData: FormData) {
  const session = await getSession();
  if (!session) redirect("/login");
  const result = await reviewWhatsAppOrderRequest(session, {
    id: String(formData.get("id") ?? ""),
    expectedVersion: Number(formData.get("expectedVersion")),
    decision: String(formData.get("decision") ?? ""),
    department: String(formData.get("department") ?? ""),
    customerKind: String(formData.get("customerKind") ?? ""),
    productReference: String(formData.get("productReference") ?? ""),
  });
  const query = new URLSearchParams(result.ok ? { requestSaved: "1" } : { requestError: result.error });
  redirect(`/sales/orders?${query}#whatsapp-requests`);
}
