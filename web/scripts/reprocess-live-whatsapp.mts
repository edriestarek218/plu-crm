import { readFileSync } from "node:fs";

const databaseUrl = readFileSync(new URL("../.env.local", import.meta.url), "utf8")
  .split(/\r?\n/)
  .find((line) => line.startsWith("DATABASE_URL="))
  ?.slice(13)
  .replace(/^['"]|['"]$/g, "");
if (!databaseUrl) throw new Error("DATABASE_URL is missing");
process.env.DATABASE_URL = databaseUrl;
process.env.AI_EXTRACTION_ENABLED = "false";
process.env.GROQ_ENABLED = "false";

const [conversationId, ...messageIds] = process.argv.slice(2);
if (!conversationId || messageIds.length === 0) throw new Error("Pass conversation ID and inbound message IDs");

const { sql } = await import("../src/server/db");
const { currentDb, withOrganization } = await import("../src/server/tenant");
const { messages } = await import("../src/server/db/schema");
const { eq, and } = await import("drizzle-orm");
const { reprocessInboundWhatsAppTicketMessage } = await import("../src/server/crm/whatsapp-tickets");

const [organization] = await sql<{ id: string | null }[]>`select app_organization_id('plu-dev') as id`;
if (!organization?.id) throw new Error("Organization not found");

const result = await withOrganization(organization.id, async () => {
  const output = [];
  for (const messageId of messageIds) {
    const [message] = await currentDb().select({ id: messages.id }).from(messages).where(and(
      eq(messages.id, messageId),
      eq(messages.organizationId, organization.id!),
      eq(messages.conversationId, conversationId),
      eq(messages.direction, "in"),
    )).limit(1);
    if (!message) throw new Error("Message does not belong to the requested inbound conversation");
    output.push(await reprocessInboundWhatsAppTicketMessage(organization.id!, messageId));
  }
  return output;
});
console.log(JSON.stringify(result));
await sql.end();
