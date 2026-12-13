import { readFileSync } from "node:fs";
import postgres from "postgres";

const raw = readFileSync(new URL("../.env.local", import.meta.url), "utf8");
const databaseUrl = raw.split(/\r?\n/).find((line) => line.startsWith("DATABASE_URL="))?.slice(13).replace(/^['"]|['"]$/g, "");
if (!databaseUrl) throw new Error("DATABASE_URL is missing");
const sql = postgres(databaseUrl, { max: 1 });

try {
  const recent = await sql`
    select m.created_at, m.external_ref, m.direction, m.id as message_id,
      c.id as conversation_id, c.customer_id, i.participant_key,
      t.id as ticket_id, t.requirements_json, t.missing_fields_json,
      t.extraction_status,
      (select count(*)::int from messages outbound
       where outbound.conversation_id = c.id and outbound.direction = 'out') as outbound_count
    from messages m
    join conversations c on c.id = m.conversation_id
    join channels ch on ch.id = c.channel_id and ch.key = 'whatsapp'
    left join communication_identities i on i.id = c.identity_id
    left join tickets t on t.conversation_id = c.id and t.archived_at is null
    where m.created_at > now() - interval '2 hours'
      and m.external_ref like 'wamid.%'
    order by m.created_at desc
    limit 10
  `;
  console.log(JSON.stringify(recent.map((row) => ({
    ...row,
    participant_key: row.participant_key ? `***${row.participant_key.slice(-4)}` : null,
  }))));
} finally {
  await sql.end();
}
