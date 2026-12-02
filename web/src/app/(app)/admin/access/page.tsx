import { redirect } from "next/navigation";
import { assignRoleAction, createRoleAction, createTeamAction, resetAccessAction, setMemberActiveAction } from "@/app/admin-actions";
import { AccountCreate } from "@/components/account-create";
import { ResetAccess } from "@/components/reset-access";
import { SubmitButton } from "@/components/submit-button";
import { hasGrant } from "@/server/access";
import { accessDirectory } from "@/server/admin/directory";
import { getSession } from "@/server/auth";

export default async function AccessPage({ searchParams }: { searchParams: Promise<{ error?: string; saved?: string }> }) {
  const session = await getSession();
  if (!session) redirect("/login");
  const directory = await accessDirectory(session);
  if (!directory) redirect("/denied");
  const params = await searchParams;
  const systemRoles = directory.roles.filter((role) => !role.organizationId && role.code !== "platform_administrator");
  return (
    <main className="mx-auto max-w-4xl">
      <p className="text-xs uppercase tracking-[0.16em] text-ink/50">Administration</p>
      <h1 className="mt-2 font-[family-name:var(--font-display)] text-4xl text-leaf">Users and access</h1>
      <p className="mt-3 max-w-2xl text-sm leading-6 text-ink/75">Active accounts: {directory.activeCount} of {directory.limit}. An active login, including the owner, uses one seat. An employee record without a login does not. Inactive accounts and platform administration are outside this count. The limit is stored on the organization and is not a performance capacity.</p>
      {params.error ? <p className="mt-4 text-sm text-red-800">{params.error}</p> : null}
      {params.saved ? <p className="mt-4 text-sm text-leaf">Saved. The next request uses the new access.</p> : null}
      <ul className="mt-6 grid gap-3">
        {directory.people.map((person) => (
          <li key={`${person.userId}-${person.role ?? "none"}`} className="rounded-lg border border-line bg-porcelain px-4 py-3 text-sm">
            <p className="font-medium">{person.name}</p>
            <p className="text-ink/70">{person.email} · {person.active ? "Active" : "Inactive"} · {person.roleLabel || person.role || "No role"}</p>
            {hasGrant(session, "organization.users", "write") ? (
              <div className="mt-2 flex flex-wrap gap-3">
                <form action={setMemberActiveAction}>
                  <input type="hidden" name="userId" value={person.userId} />
                  <input type="hidden" name="active" value={person.active ? "no" : "yes"} />
                  <button className="underline" type="submit">{person.active ? "Deactivate" : "Activate"}</button>
                </form>
                <ResetAccess userId={person.userId} />
                <form action={assignRoleAction} className="flex gap-2">
                  <input type="hidden" name="userId" value={person.userId} />
                  <select name="roleCode" defaultValue={person.role ?? ""} className="rounded border border-line bg-white px-2 py-1">
                    {systemRoles.map((role) => <option key={role.id} value={role.code}>{role.label || role.code}</option>)}
                    {directory.roles.filter((role) => role.organizationId === session.organizationId).map((role) => <option key={role.id} value={role.code}>{role.label || role.code}</option>)}
                  </select>
                  <button className="underline" type="submit">Assign role</button>
                </form>
              </div>
            ) : null}
          </li>
        ))}
      </ul>
      {hasGrant(session, "organization.users", "write") ? <AccountCreate roles={systemRoles.map((role) => ({ id: role.id, code: role.code }))} /> : null}
      {hasGrant(session, "organization.users", "write") ? (
        <form action={createTeamAction} className="mt-8 flex gap-3">
          <label className="grid gap-1 text-sm">Team<input name="name" className="rounded border border-line bg-white px-3 py-2" /></label>
          <SubmitButton label="Add team" pendingLabel="Saving" />
        </form>
      ) : null}
      {hasGrant(session, "organization.users", "write") ? (
        <form action={createRoleAction} className="mt-8 grid gap-2">
          <h2 className="text-lg text-leaf">Custom role</h2>
          <p className="text-sm text-ink/70">A custom role can include only permissions this account already has.</p>
          <label className="grid gap-1 text-sm">Name<input name="label" className="rounded border border-line bg-white px-3 py-2" /></label>
          <div className="grid gap-1 text-sm sm:grid-cols-2">
            {session.grants.map((grant) => <label key={grant} className="flex items-center gap-2"><input type="checkbox" name="grant" value={grant} />{grant}</label>)}
          </div>
          <SubmitButton label="Create role" pendingLabel="Creating" />
        </form>
      ) : null}
    </main>
  );
}
