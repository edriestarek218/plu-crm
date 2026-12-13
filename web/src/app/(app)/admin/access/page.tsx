import { FormDrawer } from "@/components/form-drawer";
import { redirect } from "next/navigation";
import { addRoleAction, cloneRoleAction, placementAction, removeRoleAction, revokeMemberSessionsAction, createRoleAction, createTeamAction, setMemberActiveAction, updateProfileAction, updateRoleGrantsAction } from "@/app/admin-actions";
import { AccountCreate } from "@/components/account-create";
import { ResetAccess } from "@/components/reset-access";
import { SubmitButton } from "@/components/submit-button";
import { hasGrant } from "@/server/access";
import { accessAudit, accessDirectory, effectivePermissions, roleCatalog } from "@/server/admin/directory";
import { getSession } from "@/server/auth";

function grantLabel(grant: string) {
  const [resource, action] = grant.split(":");
  return `${action} · ${resource.replaceAll("crm.", "").replaceAll(".", " ")}`;
}

function groupGrants(grants: string[]) {
  const groups = new Map<string, string[]>();
  for (const grant of grants) {
    const area = grant.split(":")[0].split(".")[0];
    groups.set(area, [...(groups.get(area) ?? []), grant]);
  }
  return [...groups.entries()].sort(([a], [b]) => a.localeCompare(b));
}

export default async function AccessPage({ searchParams }: { searchParams: Promise<{ error?: string; saved?: string; affected?: string }> }) {
  const session = await getSession();
  if (!session) redirect("/login");
  const directory = await accessDirectory(session);
  if (!directory) redirect("/denied");
  const params = await searchParams;
  const canWrite = hasGrant(session, "organization.users", "write");
  const [catalog, auditRows, effective] = await Promise.all([
    roleCatalog(session),
    accessAudit(session, 40),
    Promise.all(directory.people.map(async (person) => [person.userId, await effectivePermissions(session, person.userId)] as const)),
  ]);
  const effectiveByUser = new Map(effective);
  const assignable = catalog.filter((role) => role.grants.every((grant) => session.grants.includes(grant)));
  return (
    <main className="mx-auto max-w-6xl">
      <p className="text-xs uppercase tracking-[0.16em] text-ink/50">Administration</p>
      <div className="mt-2 flex flex-wrap items-end justify-between gap-3">
        <h1 className="font-[family-name:var(--font-display)] text-4xl text-leaf">Employees and access</h1>
        {canWrite ? <FormDrawer label="Add an account"><AccountCreate roles={assignable.map((role) => ({ id: role.id, code: role.code, label: role.label }))} /></FormDrawer> : null}
      </div>
      <p className="mt-3 max-w-2xl text-sm leading-6 text-ink/75">{directory.activeCount} of {directory.limit} active seats in use · {directory.people.length} people · {catalog.length} roles.</p>
      {params.error ? <p className="mt-4 text-sm text-red-800" role="alert">{params.error}</p> : null}
      {params.saved ? <p className="mt-4 text-sm text-leaf" role="status">Saved. The next request uses the new access{params.affected ? ` · ${params.affected} people affected` : ""}.</p> : null}
      <div className="mt-4 overflow-x-auto">
        <table className="directory-table">
          <thead><tr><th>Name</th><th>Login</th><th>Roles</th><th>Department · manager</th><th>Status</th>{canWrite ? <th>Actions</th> : null}</tr></thead>
          <tbody>
            {directory.people.map((person) => {
              const access = effectiveByUser.get(person.userId);
              return (
                <tr key={person.userId}>
                  <td className="font-medium">{person.name}{person.teamName ? <small className="block text-ink/55">{person.teamName}</small> : null}</td>
                  <td>{person.email}</td>
                  <td><div className="flex flex-wrap gap-1">{person.roles.length ? person.roles.map((role) => <span key={role.code} className="pill">{role.label}</span>) : <span className="text-ink/45">No role</span>}</div></td>
                  <td>{person.departmentName || <span className="text-ink/45">Unassigned</span>}{person.managerName ? <small className="block text-ink/55">Reports to {person.managerName}</small> : null}</td>
                  <td><span className="pill" data-priority={person.active ? "active" : "inactive"}>{person.active ? "Active" : "Suspended"}</span></td>
                  {canWrite ? (
                    <td>
                      <div className="flex flex-wrap items-center gap-3">
                        <form action={setMemberActiveAction}>
                          <input type="hidden" name="userId" value={person.userId} />
                          <input type="hidden" name="active" value={person.active ? "no" : "yes"} />
                          <button className="underline" type="submit">{person.active ? "Suspend" : "Activate"}</button>
                        </form>
                        <details className="row-manage">
                          <summary>Manage</summary>
                          <div className="mt-2 grid gap-4">
                            <form action={updateProfileAction} className="grid gap-2">
                              <input type="hidden" name="userId" value={person.userId} />
                              <label className="grid gap-1">Name<input name="name" defaultValue={person.name} required /></label>
                              <label className="grid gap-1">Login email<input name="email" type="email" defaultValue={person.email} required /></label>
                              <SubmitButton label="Save profile" pendingLabel="Saving" />
                            </form>
                            <div className="grid gap-2">
                              <p className="font-medium">Roles</p>
                              {person.roles.map((role) => (
                                <form key={role.code} action={removeRoleAction} className="flex items-center justify-between gap-2">
                                  <input type="hidden" name="userId" value={person.userId} />
                                  <input type="hidden" name="roleCode" value={role.code} />
                                  <span>{role.label}</span>
                                  <button className="underline" type="submit" disabled={person.roles.length < 2}>Remove</button>
                                </form>
                              ))}
                              <form action={addRoleAction} className="flex flex-wrap gap-2">
                                <input type="hidden" name="userId" value={person.userId} />
                                <select name="roleCode" aria-label={`Add a role for ${person.name}`} className="rounded border border-line bg-white px-2 py-1">
                                  {assignable.filter((role) => !person.roles.some((held) => held.code === role.code)).map((role) => <option key={role.id} value={role.code}>{role.label}</option>)}
                                </select>
                                <button className="underline" type="submit">Add role</button>
                              </form>
                            </div>
                            <form action={placementAction} className="grid gap-2">
                              <input type="hidden" name="userId" value={person.userId} />
                              <label className="grid gap-1">Department<select name="department" defaultValue={person.departmentId ?? ""}><option value="">Unassigned</option>{directory.departments.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}</select></label>
                              <label className="grid gap-1">Team<select name="team" defaultValue={person.teamId ?? ""}><option value="">Unassigned</option>{directory.teams.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}</select></label>
                              <label className="grid gap-1">Manager<select name="manager" defaultValue={directory.people.find((p) => p.employeeId && p.employeeId === person.managerEmployeeId)?.userId ?? ""}><option value="">No manager</option>{directory.people.filter((p) => p.userId !== person.userId && p.employeeId).map((p) => <option key={p.userId} value={p.userId}>{p.name}</option>)}</select></label>
                              <SubmitButton label="Save placement" pendingLabel="Saving" />
                            </form>
                            <ResetAccess userId={person.userId} />
                            <form action={revokeMemberSessionsAction}><input type="hidden" name="userId" value={person.userId} /><SubmitButton label="Revoke sessions" pendingLabel="Revoking" /></form>
                            {access ? (
                              <details>
                                <summary>Effective permissions ({access.grants.length})</summary>
                                <ul className="mt-2 grid gap-1 text-xs text-ink/75">{access.grants.map((grant) => <li key={grant}>{grantLabel(grant)}</li>)}</ul>
                              </details>
                            ) : null}
                          </div>
                        </details>
                      </div>
                    </td>
                  ) : null}
                </tr>
              );
            })}
          </tbody>
        </table>
        {directory.people.length === 0 ? <p className="empty-state">No employees yet.</p> : null}
      </div>

      <section className="mt-10">
        <h2 className="text-2xl text-leaf">Roles</h2>
        <p className="mt-1 max-w-2xl text-sm text-ink/70">Standard roles are fixed. Clone one to make a custom role, then edit its permissions. You can only grant permissions your own role already has.</p>
        <div className="mt-4 grid gap-3">
          {catalog.map((role) => (
            <details key={role.id} className="rounded border border-line bg-white/70 p-3">
              <summary className="flex flex-wrap items-center justify-between gap-2">
                <span className="font-medium">{role.label}{role.custom ? <span className="pill ml-2">Custom</span> : null}</span>
                <span className="text-sm text-ink/60">{role.grants.length} permissions · {role.holders.length} people</span>
              </summary>
              <p className="mt-2 text-sm text-ink/70">{role.holders.length ? `Held by ${role.holders.map((holder) => holder.name).join(", ")}` : "Nobody holds this role."}</p>
              {role.custom && canWrite ? (
                <form action={updateRoleGrantsAction} className="mt-3 grid gap-3">
                  <input type="hidden" name="roleId" value={role.id} />
                  {groupGrants([...new Set([...session.grants, ...role.grants])].sort()).map(([area, grants]) => (
                    <fieldset key={area} className="grid gap-1 text-sm sm:grid-cols-3">
                      <legend className="text-xs uppercase tracking-wide text-ink/50">{area}</legend>
                      {grants.map((grant) => <label key={grant} className="flex items-center gap-2"><input type="checkbox" name="grant" value={grant} defaultChecked={role.grants.includes(grant)} disabled={!session.grants.includes(grant)} />{grantLabel(grant)}</label>)}
                    </fieldset>
                  ))}
                  <p className="text-xs text-ink/60">Saving changes the access of {role.holders.length} people on their next request.</p>
                  <SubmitButton label="Save permissions" pendingLabel="Saving" />
                </form>
              ) : (
                <ul className="mt-2 grid gap-1 text-xs text-ink/70 sm:grid-cols-3">{role.grants.map((grant) => <li key={grant}>{grantLabel(grant)}</li>)}</ul>
              )}
              {canWrite && role.grants.every((grant) => session.grants.includes(grant)) ? (
                <form action={cloneRoleAction} className="mt-3 flex flex-wrap items-end gap-2">
                  <input type="hidden" name="roleId" value={role.id} />
                  <label className="grid gap-1 text-sm">New role name<input name="label" required defaultValue={`${role.label} copy`} className="rounded border border-line bg-white px-2 py-1" /></label>
                  <SubmitButton label="Clone role" pendingLabel="Cloning" />
                </form>
              ) : null}
            </details>
          ))}
        </div>
      </section>

      {canWrite ? (
        <details className="mt-6"><summary>Teams and new roles</summary>
          <form action={createTeamAction} className="mt-4 flex flex-wrap items-end gap-3">
            <label className="grid gap-1 text-sm">Team<input name="name" className="rounded border border-line bg-white px-3 py-2" /></label>
            <SubmitButton label="Add team" pendingLabel="Saving" />
          </form>
          <form action={createRoleAction} className="mt-6 grid gap-2">
            <h2 className="text-lg text-leaf">Custom role</h2>
            <p className="text-sm text-ink/70">A custom role can include only permissions this account already has.</p>
            <label className="grid gap-1 text-sm">Name<input name="label" className="rounded border border-line bg-white px-3 py-2" /></label>
            <div className="grid gap-1 text-sm sm:grid-cols-2">
              {session.grants.map((grant) => <label key={grant} className="flex items-center gap-2"><input type="checkbox" name="grant" value={grant} />{grantLabel(grant)}</label>)}
            </div>
            <SubmitButton label="Create role" pendingLabel="Creating" />
          </form>
        </details>
      ) : null}

      <section className="mt-10">
        <h2 className="text-2xl text-leaf">Access history</h2>
        {auditRows.length ? (
          <div className="mt-3 overflow-x-auto">
            <table className="directory-table">
              <thead><tr><th>When</th><th>Who</th><th>Change</th><th>Before</th><th>After</th></tr></thead>
              <tbody>
                {auditRows.map((row) => (
                  <tr key={row.id}>
                    <td>{row.createdAt.toISOString().slice(0, 16).replace("T", " ")}</td>
                    <td>{row.actorName ?? "System"}</td>
                    <td>{row.action}</td>
                    <td className="max-w-xs truncate text-xs">{row.before ? JSON.stringify(row.before) : ""}</td>
                    <td className="max-w-xs truncate text-xs">{row.after ? JSON.stringify(row.after) : ""}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : <p className="empty-state mt-3">No access changes recorded yet.</p>}
      </section>
    </main>
  );
}
