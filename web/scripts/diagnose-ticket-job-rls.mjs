import { randomUUID } from "node:crypto";
import postgres from "postgres";

const admin = postgres("postgresql://plu:plu-dev-password@localhost:5433/plu_e2e", { max: 1 });
const app = postgres("postgresql://plu_app:plu-app-dev-password@localhost:5433/plu_e2e", { max: 1 });
try {
  const [organization] = await admin`select id from organizations where key = 'plu-dev'`;
  try {
    await app.begin(async (tx) => {
      await tx`select set_config('app.current_org', ${organization.id}, true)`;
      await tx`insert into ticket_extraction_jobs (conversation_id, message_id, request_fingerprint)
        values (${randomUUID()}, ${randomUUID()}, ${randomUUID()})`;
    });
  } catch (error) {
    console.log(JSON.stringify({ code: error.code, message: error.message, table: error.table_name, constraint: error.constraint_name }));
  }
} finally {
  await app.end();
  await admin.end();
}
