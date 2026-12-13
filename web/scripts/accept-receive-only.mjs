import { createHmac, randomUUID } from "node:crypto";
import postgres from "postgres";

const databaseUrl = "postgresql://plu:plu-dev-password@localhost:5433/plu_e2e";
const endpoint = "http://127.0.0.1:3102/api/webhooks/whatsapp";
const phoneNumberId = "receive-only-test-id";
const secret = "receive-only-test-secret";
const run = randomUUID();
const sender = `990${run.replaceAll("-", "").slice(0, 10)}`;
const sql = postgres(databaseUrl, { max: 1 });

async function deliver(id, body) {
  const payload = JSON.stringify({
    object: "whatsapp_business_account",
    entry: [{ changes: [{ field: "messages", value: {
      metadata: { phone_number_id: phoneNumberId },
      contacts: [{ wa_id: sender, profile: { name: "Synthetic customer" } }],
      messages: [{ id, from: sender, type: "text", text: { body } }],
    } }] }],
  });
  const signature = `sha256=${createHmac("sha256", secret).update(payload).digest("hex")}`;
  const response = await fetch(endpoint, {
    method: "POST",
    headers: { "content-type": "application/json", "x-hub-signature-256": signature },
    body: payload,
  });
  return { status: response.status, result: await response.json() };
}

try {
  const firstId = `synthetic-${run}-1`;
  const first = await deliver(firstId, "I need a bouquet delivered tomorrow in Riyadh, budget SAR 500");
  const duplicate = await deliver(firstId, "I need a bouquet delivered tomorrow in Riyadh, budget SAR 500");
  const concurrent = await Promise.all([
    deliver(`synthetic-${run}-2`, "Please deliver to Jeddah"),
    deliver(`synthetic-${run}-3`, "The budget is SAR 600"),
  ]);
  const [counts] = await sql`
    select
      (select count(*)::int from communication_identities where participant_key = ${sender}) identities,
      (select count(*)::int from customers where id in (select customer_id from conversations where identity_id in (select id from communication_identities where participant_key = ${sender}))) customers,
      (select count(*)::int from conversations where identity_id in (select id from communication_identities where participant_key = ${sender})) conversations,
      (select count(*)::int from messages where external_ref like ${`synthetic-${run}%`}) messages,
      (select count(*)::int from tickets where conversation_id in (select id from conversations where identity_id in (select id from communication_identities where participant_key = ${sender}))) tickets,
      (select count(*)::int from ticket_extraction_jobs where external_message_ref like ${`synthetic-${run}%`}) jobs
  `;
  const [ticket] = await sql`
    select t.ticket_number, t.requirements_json, t.missing_fields_json, t.extraction_status,
      t.customer_id, t.conversation_id,
      (select count(*)::int from messages m where m.conversation_id = t.conversation_id and m.direction = 'out') outbound,
      (select count(*)::int from ticket_field_provenance f where f.ticket_id = t.id) provenance
    from tickets t
    where t.conversation_id in (
      select c.id from conversations c join communication_identities i on i.id = c.identity_id
      where i.participant_key = ${sender}
    )
    limit 1
  `;
  console.log(JSON.stringify({ first, duplicate, concurrent, counts, ticket }));
  if (first.status !== 200 || duplicate.status !== 200 || concurrent.some((item) => item.status !== 200)) process.exitCode = 1;
  if (counts.identities !== 1 || counts.customers !== 1 || counts.conversations !== 1 || counts.messages !== 3 || counts.tickets !== 1 || counts.jobs !== 3) process.exitCode = 1;
  if (!ticket?.customer_id || !ticket?.conversation_id || ticket?.outbound !== 0 || ticket?.provenance < 4) process.exitCode = 1;
} finally {
  await sql.end();
}
