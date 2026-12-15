/** E42: max(0, reference date − due date) for an open follow-up; blank once completed. ISO dates (YYYY-MM-DD). */
export function daysOverdue(dueOn: string | null, referenceOn: string | null, completed: boolean): number | null {
  if (completed || !dueOn || !referenceOn) return null;
  const days = (Date.parse(`${referenceOn}T00:00:00Z`) - Date.parse(`${dueOn}T00:00:00Z`)) / 86_400_000;
  return Number.isFinite(days) ? Math.max(0, days) : null;
}

/** E43: an open lead with no next follow-up date belongs in the missing-follow-up queue. */
export const missingFollowUp = (leadOpen: boolean, nextFollowUpOn: string | null) => leadOpen && !nextFollowUpOn;
