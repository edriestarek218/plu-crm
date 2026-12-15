import type { Session } from "@/server/access";
import { ACCEPTED_EXTENSIONS, filesForRecord } from "@/server/files";

/** Uploaded files linked to a customer or lead, with an upload form for folders the caller can write to. */
export async function LinkedFiles({ session, customerId, leadId, returnTo }: { session: Session; customerId?: string; leadId?: string; returnTo: string }) {
  const result = await filesForRecord(session, { customerId, leadId });
  if (!result) return null;
  return (
    <section className="grid gap-2 text-sm">
      <h3 className="text-leaf">Files</h3>
      <ul className="grid gap-2">
        {result.files.map((file) => <li key={file.id} className="rounded border border-line bg-porcelain px-3 py-2"><a className="text-leaf underline" href={`/api/files/${file.id}`}>{file.originalName}</a></li>)}
        {result.files.length === 0 ? <li className="text-ink/60">No files.</li> : null}
      </ul>
      {result.uploadFolders.length ? (
        <form action="/api/files" method="post" encType="multipart/form-data" className="flex flex-wrap items-end gap-3">
          {customerId ? <input type="hidden" name="customerId" value={customerId} /> : null}
          {leadId ? <input type="hidden" name="leadId" value={leadId} /> : null}
          <input type="hidden" name="return" value={returnTo} />
          <label className="grid gap-1">Folder<select name="folderId" className="rounded border border-line bg-white px-3 py-2">{result.uploadFolders.map((folder) => <option key={folder.id} value={folder.id}>{folder.name}</option>)}</select></label>
          <label className="grid gap-1">File<input type="file" name="file" required accept={ACCEPTED_EXTENSIONS} className="rounded border border-line bg-white px-3 py-2" /></label>
          <button className="rounded bg-leaf px-4 py-2 text-white" type="submit">Upload</button>
        </form>
      ) : null}
    </section>
  );
}
