/**
 * Creates the first owner account on a database that has no users yet.
 * Usage (from web/): DATABASE_URL=<maintainer url> npx tsx scripts/create-owner.mts --name "Your Name" --email you@example.com [--org plu-dev]
 * Prints a temporary password once; it must be changed at first sign-in and expires in 24 hours.
 * Everyone else is then created from Employees → Access.
 */
import bcrypt from "bcryptjs";
import postgres from "postgres";
import { generateTemporaryPassword, temporaryExpiry } from "../src/server/ops/passwords";

function arg(flag: string) {
  const index = process.argv.indexOf(flag);
  return index > 0 ? (process.argv[index + 1] ?? "").trim() : "";
}

const name = arg("--name");
const email = arg("--email").toLowerCase();
const orgKey = arg("--org") || "plu-dev";
if (!name || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
  console.error('Usage: npx tsx scripts/create-owner.mts --name "Your Name" --email you@example.com [--org plu-dev]');
  process.exit(1);
}
if (!process.env.DATABASE_URL) {
  console.error("Set DATABASE_URL to the maintainer (superuser) connection of the target database.");
  process.exit(1);
}

const sql = postgres(process.env.DATABASE_URL, { max: 1, onnotice: () => {} });
try {
  const temporaryPassword = generateTemporaryPassword();
  const passwordHash = await bcrypt.hash(temporaryPassword, 10);
  const result = await sql.begin(async (tx) => {
    const [org] = await tx<{ id: string; name: string }[]>`select id, name from organizations where key = ${orgKey}`;
    if (!org) throw new Error(`No organization with key "${orgKey}".`);
    const [role] = await tx<{ id: string }[]>`select id from roles where code = 'owner' and organization_id is null`;
    if (!role) throw new Error("The global owner role is missing; run the migrations first.");
    const [taken] = await tx`select 1 from users where email = ${email}`;
    if (taken) throw new Error(`An account with ${email} already exists.`);
    await tx`select set_config('app.current_org', ${org.id}, true)`;
    const [user] = await tx<{ id: string }[]>`
      insert into users (email, name, password_hash, active, must_change_password, password_expires_at)
      values (${email}, ${name}, ${passwordHash}, true, true, ${temporaryExpiry()}) returning id`;
    await tx`insert into organization_memberships (organization_id, user_id) values (${org.id}, ${user.id})`;
    await tx`insert into user_roles (user_id, role_id) values (${user.id}, ${role.id})`;
    await tx`insert into employees (organization_id, user_id, display_name) values (${org.id}, ${user.id}, ${name})`;
    await tx`insert into audit_events (organization_id, actor_id, action, entity, entity_id, after)
      values (${org.id}, null, 'user.created', 'user', ${user.id}, ${sql.json({ via: "create-owner script", role: "owner" })})`;
    return org.name;
  });
  console.log(`Owner account created for ${email} in ${result}.`);
  console.log(`Temporary password (shown once, valid 24 hours): ${temporaryPassword}`);
} catch (error) {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
} finally {
  await sql.end({ timeout: 5 });
}
