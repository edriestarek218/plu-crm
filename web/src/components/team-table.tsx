import Link from "next/link";
import type { TeamRow } from "@/server/analytics/team-activity";

function cell(value: number | null) {
  return value === null ? <span title="Not available for your role" aria-label="Not available">—</span> : value;
}

/** Operational counts per employee. Counts only: no score, rank, weight, or commission. */
export function TeamTable({ rows, aiReplies, unattributed, periodQuery }: { rows: TeamRow[]; aiReplies: number | null; unattributed: number | null; periodQuery: string }) {
  if (!rows.length) return <p className="dash-empty">No employees are stored.</p>;
  return (
    <>
      <div className="table-scroll">
        <table className="team-table">
          <thead>
            <tr>
              <th>Employee</th><th>Conversations handled</th><th>Human replies</th><th>Takeovers</th><th>Leads won</th><th>Leads lost</th><th>Tasks completed</th><th>Open now: conversations / leads / tasks</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => (
              <tr key={row.employeeId}>
                <th scope="row"><Link href={`/admin/supervision?employee=${row.employeeId}${periodQuery ? `&${periodQuery}` : ""}`}>{row.name}</Link>{row.department ? <small>{row.department}</small> : null}</th>
                <td>{cell(row.conversationsHandled)}</td><td>{cell(row.humanReplies)}</td><td>{cell(row.humanTakeovers)}</td>
                <td>{cell(row.leadsWon)}</td><td>{cell(row.leadsLost)}</td><td>{cell(row.tasksCompleted)}</td>
                <td>{cell(row.openConversations)} / {cell(row.openLeads)} / {cell(row.openTasks)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="dash-note">
        {aiReplies !== null ? `AI replies in the period: ${aiReplies} (organization total, not attributed to an employee). ` : ""}
        {unattributed !== null ? `Human replies with no employee recorded: ${unattributed}. ` : ""}
        Human replies are recorded outgoing messages with a human actor and an employee id. AI replies are never counted as human replies. Definitions are in the employee performance registry.
      </p>
    </>
  );
}
