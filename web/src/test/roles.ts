import postgres from "postgres";

/**
 * Global roles (no organization) can only be written by the maintainer connection: RLS on `roles` stops plu_app (B106).
 * Returns the rows in the order asked, creating any that are missing.
 */
export async function globalRoles(codes: string[]): Promise<{ id: string; code: string; label: string; organizationId: string | null }[]> {
  const admin = postgres(process.env.DATABASE_URL ?? "", { max: 1, onnotice: () => {} });
  try {
    for (const code of codes) await admin`insert into roles (code) values (${code}) on conflict do nothing`;
    const rows = await admin<{ id: string; code: string; label: string; organizationId: string | null }[]>`select id, code, label, organization_id as "organizationId" from roles where organization_id is null and code in ${admin(codes)}`;
    return codes.map((code) => rows.find((row) => row.code === code)!);
  } finally {
    await admin.end({ timeout: 5 });
  }
}
