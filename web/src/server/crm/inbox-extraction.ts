import { and, desc, eq, sql } from "drizzle-orm";
import { hasGrant, type Session } from "../access";
import { conversations, messages, ticketExtractionJobs } from "../db/schema";
import { currentDb, withTenant } from "../tenant";
import { conversationScope } from "./inbox";

export async function latestInboxExtraction(session: Session, id: string) {
  if (!session.organizationId || !hasGrant(session, "crm.conversations", "read") ||
    !hasGrant(session, "crm.messages", "read")) return null;
  return withTenant(session, async () => {
    const visible = await conversationScope(session);
    const [row] = await currentDb().select({
      adapter: ticketExtractionJobs.adapterKey,
      fields: ticketExtractionJobs.extractedJson,
      missing: ticketExtractionJobs.missingFieldsJson,
      error: ticketExtractionJobs.errorText,
      message: ticketExtractionJobs.messageId,
    }).from(ticketExtractionJobs)
      .innerJoin(conversations, eq(conversations.id, ticketExtractionJobs.conversationId))
      .innerJoin(messages, and(eq(messages.id, ticketExtractionJobs.messageId), eq(messages.conversationId, conversations.id)))
      .where(and(eq(conversations.id, id), eq(messages.direction, "in"), eq(messages.recordingState, "recorded"), visible))
      .orderBy(desc(messages.createdAt), sql`${messages.receiptSequence} desc nulls last`, desc(ticketExtractionJobs.createdAt), desc(ticketExtractionJobs.id))
      .limit(1);
    return row ?? null;
  });
}
