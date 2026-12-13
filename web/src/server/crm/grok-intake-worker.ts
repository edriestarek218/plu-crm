import { and, desc, eq, inArray, lt, or, sql } from "drizzle-orm";
import { messages, ticketExtractionJobs } from "../db/schema";
import { currentDb, withOrganization } from "../tenant";
import { whatsappOrderIntakeEnabled } from "./features";
import { extractWithGrok, grokOrderIntakeConfig } from "./grok-order-intake";
import { syncWhatsAppOrderDraft } from "./whatsapp-orders";

/** Claim a single durable extraction job. The webhook never waits on the model.
 * The row lock prevents two workers using the same message; failures leave staged
 * rules available and a crash releases the claim for another worker.
 */
export async function processNextGrokIntake(organizationId: string): Promise<boolean> {
  return withOrganization(organizationId, async () => {
    const [job] = await currentDb().select().from(ticketExtractionJobs).where(and(
      eq(ticketExtractionJobs.organizationId, organizationId),
      eq(ticketExtractionJobs.status, "staged"),
      eq(ticketExtractionJobs.adapterKey, "grok-pending"),
    )).orderBy(ticketExtractionJobs.createdAt, ticketExtractionJobs.id).limit(1).for("update", { skipLocked: true });
    if (!job) return false;

    const [trigger] = await currentDb().select().from(messages).where(and(
      eq(messages.id, job.messageId),
      eq(messages.conversationId, job.conversationId),
      eq(messages.direction, "in"),
    )).limit(1);
    if (!trigger) {
      await currentDb().update(ticketExtractionJobs).set({
        adapterKey: "rules", status: "failed", errorText: "Source message unavailable.", completedAt: new Date(),
      }).where(eq(ticketExtractionJobs.id, job.id));
      return true;
    }

    const config = grokOrderIntakeConfig();
    const intake = whatsappOrderIntakeEnabled();
    let adapterKey = "rules";
    let error = "";
    let extracted = job.extractedJson;
    if (intake && config.configured) {
      const history = await currentDb().select({ body: messages.body }).from(messages).where(and(
        eq(messages.conversationId, job.conversationId),
        eq(messages.direction, "in"),
        inArray(messages.messageType, ["text", "interactive", "button"]),
        or(lt(messages.createdAt, trigger.createdAt), trigger.receiptSequence === null ? undefined : and(
          eq(messages.createdAt, trigger.createdAt), lt(messages.receiptSequence, trigger.receiptSequence),
        )),
      )).orderBy(desc(messages.createdAt), sql`${messages.receiptSequence} desc nulls last`, desc(messages.id)).limit(7);
      try {
        const fields = await extractWithGrok([...history.reverse().map((row) => row.body), trigger.body], config);
        // The adapter's labels are authoritative for this automated suggestion; a
        // missing classification must not masquerade as an xAI-supplied value.
        extracted = Object.fromEntries([...Object.entries(extracted).filter(([key]) =>
          ["customer_name", "request_type", "color", "match.customer_id", "match.basis"].includes(key)), ...Object.entries(fields)]);
        adapterKey = `grok:${config.model}`;
      } catch {
        error = "Grok extraction failed; kept local rules for review.";
      }
    } else {
      error = "Grok is not configured; kept local rules for review.";
    }
    if (intake) await syncWhatsAppOrderDraft({
      organizationId, conversationId: job.conversationId, messageId: job.messageId, fields: extracted, adapterKey,
    });
    await currentDb().update(ticketExtractionJobs).set({
      adapterKey,
      extractedJson: extracted,
      missingFieldsJson: ["product", "delivery_date", "city", "budget"].filter((key) => !extracted[key]),
      errorText: error,
      completedAt: new Date(),
    }).where(eq(ticketExtractionJobs.id, job.id));
    return true;
  });
}
