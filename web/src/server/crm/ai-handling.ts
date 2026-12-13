import { and, desc, eq } from "drizzle-orm";
import { hasGrant, type Session } from "../access";
import { aiDispatchJobs, conversations, messages } from "../db/schema";
import { currentDb, withTenant } from "../tenant";
import { invalidatePendingAiJobs, takeOverConversation } from "./inbox";
import { aiAutoReplyEnabled, aiCopilotEnabled, aiHandlingModesEnabled } from "./features";

export type AiAdapter = {
  key: string;
  generateSuggestion(input: { conversationId: string; latestCustomerMessage: string }): Promise<{ body: string }>;
};

/** Deterministic fake adapter for acceptance tests. Never contacts Groq or Meta. */
export const fakeAiAdapter: AiAdapter = {
  key: "fake",
  async generateSuggestion(input) {
    return { body: `[AI suggestion] Thanks for contacting us about: ${input.latestCustomerMessage.slice(0, 120)}` };
  },
};

export function getAiAdapter(key = "fake"): AiAdapter {
  if (key === "fake") return fakeAiAdapter;
  // Live Groq remains disabled until explicit activation.
  return fakeAiAdapter;
}

const AI_DISABLED = "AI handling is disabled while extraction-only mode is on.";

export async function queueAiSuggestion(session: Session, conversationId: string, adapterKey = "fake") {
  if (!hasGrant(session, "crm.conversations", "write")) return { ok: false as const, error: "Forbidden" };
  if (!aiHandlingModesEnabled() || !aiCopilotEnabled()) return { ok: false as const, error: AI_DISABLED };
  return withTenant(session, async () => {
    const [conversation] = await currentDb().select().from(conversations).where(eq(conversations.id, conversationId)).limit(1);
    if (!conversation) return { ok: false as const, error: "Forbidden" };
    if (conversation.handlingMode !== "ai_handling" && conversation.handlingMode !== "ai_copilot") {
      return { ok: false as const, error: "AI suggestions require AI handling or copilot mode." };
    }
    const [latest] = await currentDb().select().from(messages)
      .where(and(eq(messages.conversationId, conversationId), eq(messages.direction, "in")))
      .orderBy(desc(messages.createdAt))
      .limit(1);
    const adapter = getAiAdapter(adapterKey);
    const suggestion = await adapter.generateSuggestion({
      conversationId,
      latestCustomerMessage: latest?.body ?? conversation.subject,
    });
    const [job] = await currentDb().insert(aiDispatchJobs).values({
      conversationId,
      expectedOwnershipVersion: conversation.assignmentVersion,
      status: "pending",
      suggestionBody: suggestion.body,
      adapterKey: adapter.key,
      createdBy: session.userId,
    }).returning();
    return { ok: true as const, jobId: job.id, suggestion: suggestion.body, ownershipVersion: conversation.assignmentVersion };
  });
}

/**
 * Attempt automatic AI dispatch. Revalidates ownership immediately before send.
 * A human takeover that bumps assignmentVersion invalidates the pending job.
 */
export async function dispatchPendingAiJob(session: Session, jobId: string, autoSend: boolean) {
  if (!hasGrant(session, "crm.conversations", "write")) return { ok: false as const, error: "Forbidden" };
  if (!aiHandlingModesEnabled()) return { ok: false as const, error: AI_DISABLED };
  return withTenant(session, async () => {
    const [job] = await currentDb().select().from(aiDispatchJobs).where(eq(aiDispatchJobs.id, jobId)).limit(1);
    if (!job) return { ok: false as const, error: "Job not found." };
    if (job.status !== "pending") return { ok: false as const, error: `Job is ${job.status}.` };
    const [conversation] = await currentDb().select().from(conversations).where(eq(conversations.id, job.conversationId)).limit(1);
    if (!conversation) return { ok: false as const, error: "Conversation missing." };
    if (conversation.assignmentVersion !== job.expectedOwnershipVersion) {
      await currentDb().update(aiDispatchJobs).set({ status: "invalidated", invalidatedAt: new Date() }).where(eq(aiDispatchJobs.id, jobId));
      return { ok: false as const, error: "Ownership changed. Pending AI response invalidated.", invalidated: true as const };
    }
    if (conversation.handlingMode === "human_handling") {
      await currentDb().update(aiDispatchJobs).set({ status: "invalidated", invalidatedAt: new Date() }).where(eq(aiDispatchJobs.id, jobId));
      return { ok: false as const, error: "Human handling is active. Automatic AI dispatch stopped.", invalidated: true as const };
    }
    if (!autoSend || !aiAutoReplyEnabled() || conversation.handlingMode === "ai_copilot") {
      await currentDb().update(aiDispatchJobs).set({ status: "suggested", dispatchedAt: new Date() }).where(eq(aiDispatchJobs.id, jobId));
      return { ok: true as const, sent: false as const, suggestion: job.suggestionBody };
    }
    if (conversation.handlingMode !== "ai_handling") {
      await currentDb().update(aiDispatchJobs).set({ status: "invalidated", invalidatedAt: new Date() }).where(eq(aiDispatchJobs.id, jobId));
      return { ok: false as const, error: "AI automatic sending is not enabled for this conversation.", invalidated: true as const };
    }
    const [created] = await currentDb().insert(messages).values({
      conversationId: conversation.id,
      direction: "out",
      recordingState: "recorded",
      body: job.suggestionBody,
      actorKind: "ai",
      ownershipVersionAtSend: conversation.assignmentVersion,
      senderLabel: "AI assistant",
      provenance: "Generated by the fake AI adapter. Not delivered by a live provider.",
      createdBy: session.userId,
    }).returning();
    await currentDb().update(aiDispatchJobs).set({ status: "dispatched", dispatchedAt: new Date() }).where(eq(aiDispatchJobs.id, jobId));
    await currentDb().update(conversations).set({ lastMessageAt: created.createdAt, lastActivityAt: created.createdAt, updatedAt: new Date() }).where(eq(conversations.id, conversation.id));
    return { ok: true as const, sent: true as const, messageId: created.id };
  });
}

export async function humanTakeoverStopsAi(session: Session, conversationId: string, version: number) {
  const result = await takeOverConversation(session, conversationId, version);
  if (!result.ok) return result;
  await withTenant(session, () => invalidatePendingAiJobs(conversationId, result.assignmentVersion!));
  return result;
}
