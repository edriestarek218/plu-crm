import { ArrowUpRight } from "lucide-react";
import Link from "next/link";

const FLAGS = [
  ["DUPLICATE INVOICE", "Duplicate invoice"],
  ["MISSING LEAD ID", "Missing lead ID"],
  ["INCOMPLETE DIRECT COSTS", "Incomplete costs"],
  ["NEGATIVE GP — REVIEW", "Negative gross profit"],
] as const;

const format = (count: number) => count.toLocaleString("en-US");
const statusHref = (status: string) => `/finance/invoices?status=${encodeURIComponent(status)}`;

export function InvoiceSnapshot({ ledger, showReports, showExceptions }: {
  ledger: { invoiceCount: number; statuses: { label: string | null; count: number }[] };
  showReports: boolean;
  showExceptions: boolean;
}) {
  const statuses = new Map(ledger.statuses.map(({ label, count }) => [label, count]));
  const ready = statuses.get("READY") ?? 0;
  const flags = FLAGS.map(([status, label]) => ({ status, label, count: statuses.get(status) ?? 0 })).filter(({ count }) => count > 0);
  const flagged = flags.reduce((total, { count }) => total + count, 0);
  const noStatus = [...statuses].reduce((total, [label, count]) => total + (label?.trim() ? 0 : count), 0);
  const otherStatus = ledger.invoiceCount - ready - flagged - noStatus;

  return (
    <section className="crm-home-panel crm-home-invoices" aria-labelledby="crm-home-ledger">
      <header className="crm-home-panel-heading">
        <h2 id="crm-home-ledger">Invoice ledger</h2>
        <Link href="/finance/invoices" className="crm-home-inline-link">View ledger <ArrowUpRight aria-hidden="true" /></Link>
      </header>
      {ledger.invoiceCount ? (
        <>
          <dl className="crm-home-ledger-totals">
            <div><dt>Invoice rows</dt><dd>{format(ledger.invoiceCount)}</dd></div>
            <div><dt>Ready</dt><dd><Link href={statusHref("READY")} aria-label={`${format(ready)} ready invoice rows`}>{format(ready)}</Link></dd></div>
            <div data-flagged={flagged > 0}><dt>Flagged</dt><dd>{format(flagged)}</dd></div>
          </dl>
          {flags.length || noStatus || otherStatus ? (
            <ul className="crm-home-rows" aria-label="Invoice status breakdown">
              {flags.map(({ status, label, count }) => (
                <li key={status}><Link href={statusHref(status)}><span>{label}</span><strong>{format(count)}</strong></Link></li>
              ))}
              {noStatus > 0 ? <li><span className="crm-home-static-row"><span>No calculated status</span><strong>{format(noStatus)}</strong></span></li> : null}
              {otherStatus > 0 ? <li><span className="crm-home-static-row"><span>Other status</span><strong>{format(otherStatus)}</strong></span></li> : null}
            </ul>
          ) : null}
          <p className="crm-home-caption">One primary status per row. The review queue can list multiple issues for the same invoice. Ready does not mean approved.</p>
        </>
      ) : <p className="crm-home-caption">No invoices recorded.</p>}
      {showReports || showExceptions ? (
        <div className="crm-home-finance-links">
          {showExceptions ? <Link className="crm-home-inline-link" href="/finance/exceptions?status=open">Review queue <ArrowUpRight aria-hidden="true" /></Link> : null}
          {showReports ? <Link className="crm-home-inline-link" href="/finance/reports">Finance reports <ArrowUpRight aria-hidden="true" /></Link> : null}
        </div>
      ) : null}
    </section>
  );
}
