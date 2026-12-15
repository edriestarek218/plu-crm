import Link from "next/link";
import { redirect } from "next/navigation";
import { createFolderAction } from "@/app/admin-security-actions";
import { hasGrant } from "@/server/access";
import { getSession } from "@/server/auth";
import { listFolders } from "@/server/files";

export default async function FilesPage({ searchParams }: { searchParams: Promise<{ error?: string }> }) {
  const session = await getSession();
  if (!session) redirect("/login");
  const folders = await listFolders(session);
  if (!folders) redirect("/denied");
  const params = await searchParams;
  return (
    <main className="mx-auto max-w-3xl">
      <p className="text-xs uppercase tracking-[0.16em] text-ink/50">Files</p>
      <h1 className="mt-2 font-[family-name:var(--font-display)] text-4xl text-leaf">Folders</h1>
      <p className="mt-3 text-sm text-ink/75">Folders you can open. An owner decides which roles can read or upload in each folder.</p>
      {params.error ? <p className="mt-4 text-sm text-red-800">{params.error}</p> : null}
      <ul className="mt-6 grid gap-2 text-sm">
        {folders.map((folder) => (
          <li key={folder.id} className="rounded-lg border border-line bg-porcelain px-4 py-3">
            <Link className="text-leaf underline" href={`/files/${folder.id}`}>{folder.name}</Link>
            <span className="text-ink/60"> · {folder.access === "write" ? "read and upload" : "read only"}</span>
          </li>
        ))}
        {folders.length === 0 ? <li className="text-ink/60">No folders are shared with your role.</li> : null}
      </ul>
      {hasGrant(session, "files", "admin") ? (
        <form action={createFolderAction} className="mt-8 flex gap-3">
          <input name="name" required maxLength={80} placeholder="Folder name" aria-label="Folder name" className="rounded border border-line bg-white px-3 py-2 text-sm" />
          <button className="rounded bg-leaf px-4 py-2 text-sm text-white" type="submit">Create folder</button>
        </form>
      ) : null}
    </main>
  );
}
