import Link from "next/link";
import { redirect } from "next/navigation";
import { deleteFileAction, setFolderGrantAction } from "@/app/admin-security-actions";
import { getSession } from "@/server/auth";
import { ACCEPTED_EXTENSIONS, folderDetail, maxFileBytes } from "@/server/files";

const input = "rounded border border-line bg-white px-3 py-2";

export default async function FolderPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ error?: string; saved?: string }> }) {
  const session = await getSession();
  if (!session) redirect("/login");
  const { id } = await params;
  const detail = await folderDetail(session, id);
  if (!detail) redirect("/denied");
  const query = await searchParams;
  const grantOf = (roleId: string) => detail.grants.find((grant) => grant.roleId === roleId)?.access ?? "none";
  return (
    <main className="mx-auto max-w-4xl">
      <p className="text-xs uppercase tracking-[0.16em] text-ink/50"><Link className="underline" href="/files">Files</Link></p>
      <h1 className="mt-2 font-[family-name:var(--font-display)] text-4xl text-leaf">{detail.folder.name}</h1>
      {query.error ? <p className="mt-4 text-sm text-red-800">{query.error}</p> : null}
      {query.saved ? <p className="mt-4 text-sm text-leaf">Saved.</p> : null}
      <table className="mt-6 w-full text-sm">
        <thead><tr className="text-left text-ink/60"><th>Name</th><th>Size</th><th>Uploaded</th><th>By</th><th /></tr></thead>
        <tbody>
          {detail.files.map(({ file, uploadedBy }) => (
            <tr key={file.id} className="border-t border-line">
              <td className="py-2"><a className="text-leaf underline" href={`/api/files/${file.id}`}>{file.originalName}</a></td>
              <td>{(file.sizeBytes / 1024).toFixed(0)} KB</td>
              <td>{file.createdAt.toISOString().slice(0, 16).replace("T", " ")}</td>
              <td>{uploadedBy}</td>
              <td>{detail.access === "write" ? <form action={deleteFileAction}><input type="hidden" name="id" value={file.id} /><button className="text-red-800 underline" type="submit">Delete</button></form> : null}</td>
            </tr>
          ))}
          {detail.files.length === 0 ? <tr><td colSpan={5} className="py-2 text-ink/60">No files yet.</td></tr> : null}
        </tbody>
      </table>
      {detail.access === "write" ? (
        <form action="/api/files" method="post" encType="multipart/form-data" className="mt-6 grid gap-3 rounded-lg border border-line bg-porcelain p-4">
          <input type="hidden" name="folderId" value={detail.folder.id} />
          <input type="hidden" name="return" value={`/files/${detail.folder.id}`} />
          <label className="grid gap-1 text-sm">File (up to {maxFileBytes() / 1024 / 1024} MB: {ACCEPTED_EXTENSIONS})<input type="file" name="file" required accept={ACCEPTED_EXTENSIONS} className={input} /></label>
          <button className="w-fit rounded bg-leaf px-4 py-2 text-sm text-white" type="submit">Upload</button>
        </form>
      ) : null}
      {detail.roles.length ? (
        <section className="mt-8">
          <h2 className="text-lg text-leaf">Who can open this folder</h2>
          <ul className="mt-2 grid gap-2 text-sm">
            {detail.roles.map((role) => (
              <li key={role.id}>
                <form action={setFolderGrantAction} className="flex items-center gap-3">
                  <input type="hidden" name="folderId" value={detail.folder.id} />
                  <input type="hidden" name="roleId" value={role.id} />
                  <span className="w-64">{role.label || role.code}</span>
                  <select name="access" defaultValue={grantOf(role.id)} aria-label={`Access for ${role.label || role.code}`} className={input}>
                    <option value="none">No access</option><option value="read">Read</option><option value="write">Read and upload</option>
                  </select>
                  <button className="text-leaf underline" type="submit">Save</button>
                </form>
              </li>
            ))}
          </ul>
        </section>
      ) : null}
    </main>
  );
}
