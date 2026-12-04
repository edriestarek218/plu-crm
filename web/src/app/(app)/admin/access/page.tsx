import { FormDrawer } from "@/components/form-drawer";
import { redirect } from "next/navigation";
import { placementAction, revokeMemberSessionsAction, assignRoleAction, createRoleAction, createTeamAction, setMemberActiveAction } from "@/app/admin-actions";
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
  const canWrite = hasGrant(session, "organization.users", "write");
  const systemRoles = directory.roles.filter((role) => !role.organizationId && role.code !== "platform_administrator");
  const orgRoles = directory.roles.filter((role) => role.organizationId === session.organizationId);
  return (
    <main className="mx-auto max-w-6xl">
      <p className="text-xs uppercase tracking-[0.16em] text-ink/50">Administration</p>
      <div className="mt-2 flex flex-wrap items-end justify-between gap-3">
        <h1 className="font-[family-name:var(--font-display)] text-4xl text-leaf">Employees</h1>
        {canWrite ? <FormDrawer label="Add an account"><AccountCreate roles={[...systemRoles, ...orgRoles].map((role) => ({ id: role.id, code: role.code, label: role.label }))} /></FormDrawer> : null}
      </div>
      <p className="mt-3 max-w-2xl text-sm leading-6 text-ink/75">{directory.activeCount} of {directory.limit} active seats in use · {directory.people.length} people.</p>
      {params.error ? <p className="mt-4 text-sm text-red-800" role="alert">{params.error}</p> : null}
      {params.saved ? <p className="mt-4 text-sm text-leaf" role="status">Saved. The next request uses the new access.</p> : null}
      <div className="mt-4 overflow-x-auto">
        <table className="directory-table">
          <thead><tr><th>Name</th><th>Login</th><th>Role</th><th>Department</th><th>Status</th>{canWrite ? <th>Actions</th> : null}</tr></thead>
          <tbody>
            {directory.people.map((person) => (
              <tr key={person.userId}>
                <td className="font-medium">{person.name}{person.teamName ? <small className="block text-ink/55">{person.teamName}</small> : null}</td>
                <td>{person.email}</td>
                <td>{person.roleLabel || person.role || "No role"}</td>
                <td>{person.departmentName || <span className="text-ink/45">Unassigned</span>}</td>
                <td><span className="pill" data-priority={person.active ? "active" : "inactive"}>{person.active ? "Active" : "Inactive"}</span></td>
                {canWrite ? (
                  <td>
                    <div className="flex flex-wrap items-center gap-3">
                      <form action={setMemberActiveAction}>
                        <input type="hidden" name="userId" value={person.userId} />
                        <input type="hidden" name="active" value={person.active ? "no" : "yes"} />
                        <button className="underline" type="submit">{person.active ? "Deactivate" : "Activate"}</button>
                      </form>
                      <details className="row-manage">
                        <summary>Manage</summary>
                        <div className="mt-2 grid gap-3">
                          <form action={assignRoleAction} className="flex flex-wrap gap-2">
                            <input type="hidden" name="userId" value={person.userId} />
                            <select name="roleCode" aria-label={`Role for ${person.name}`} defaultValue={person.role ?? ""} className="rounded border border-line bg-white px-2 py-1">
                              {!person.role ? <option value="">No role</option> : null}
                              {systemRoles.map((role) => <option key={role.id} value={role.code}>{role.label || role.code}</option>)}
                              {orgRoles.map((role) => <option key={role.id} value={role.code}>{role.label || role.code}</option>)}
                            </select>
                            <button className="underline" type="submit">Assign role</button>
                          </form>
                          <form action={placementAction} className="grid gap-2">
                            <input type="hidden" name="userId" value={person.userId} />
                            <label className="grid gap-1">Department<select name="department" defaultValue={person.departmentId ?? ""}><option value="">Unassigned</option>{directory.departments.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}</select></label>
                            <label className="grid gap-1">Team<select name="team" defaultValue={person.teamId ?? ""}><option value="">Unassigned</option>{directory.teams.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}</select></label>
                            <SubmitButton label="Save placement" pendingLabel="Saving" />
                          </form>
                          <ResetAccess userId={person.userId} />
                          <form action={revokeMemberSessionsAction}><input type="hidden" name="userId" value={person.userId} /><SubmitButton label="Revoke sessions" pendingLabel="Revoking" /></form>
                        </div>
                      </details>
                    </div>
                  </td>
                ) : null}
              </tr>
            ))}
          </tbody>
        </table>
        {directory.people.length === 0 ? <p className="empty-state">No employees yet.</p> : null}
      </div>
      {canWrite ? (
        <details className="mt-6"><summary>Teams and advanced permissions</summary>
          <form action={createTeamAction} className="mt-4 flex flex-wrap items-end gap-3">
            <label className="grid gap-1 text-sm">Team<input name="name" className="rounded border border-line bg-white px-3 py-2" /></label>
            <SubmitButton label="Add team" pendingLabel="Saving" />
          </form>
          <form action={createRoleAction} className="mt-6 grid gap-2">
            <h2 className="text-lg text-leaf">Custom role</h2>
            <p className="text-sm text-ink/70">A custom role can include only permissions this account already has.</p>
            <label className="grid gap-1 text-sm">Name<input name="label" className="rounded border border-line bg-white px-3 py-2" /></label>
            <div className="grid gap-1 text-sm sm:grid-cols-2">
              {session.grants.map((grant) => <label key={grant} className="flex items-center gap-2"><input type="checkbox" name="grant" value={grant} />{grant.split(":").reverse().join(" ").replaceAll("crm.", "").replaceAll(".", " ")}</label>)}
            </div>
            <SubmitButton label="Create role" pendingLabel="Creating" />
          </form>
        </details>
      ) : null}
    </main>
  );
}
