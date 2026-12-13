# PLU employee data visibility matrix

Date: 2026-12-05.

Server-side authorization is enforced in backend services, not only navigation.

## Visibility matrix (current implementation)

| Dataset | Owner | Manager | Sales | Support | Employee | Finance |
| --- | --- | --- | --- | --- | --- | --- |
| Customers | tenant | department | own/department per scope logic | tenant | limited | no write focus |
| Leads | tenant | department | own/department | tenant for support role | limited | none |
| Conversations | tenant | department read | own + unassigned active queue | tenant | own + unassigned | none |
| Messages send | assigned owner only | only after claim/takeover | assigned only | assigned only unless takeover | assigned only | none |
| Tickets | tenant | department | own/assigned | tenant | read-limited | none |
| Tasks | tenant-level with grants | read | assigned / own | write with grants | read+write assigned | none |
| Performance counts | tenant supervisors | by granted visibility | no organization-wide view | tenant supervisors | no organization-wide view | none |
| Studio / equations | ScorTech technical only | no | no | no | no | no |

## Confidentiality controls verified

- Authorization checks are in server functions (`conversationScope`, `taskScope`, customer/lead scopes).
- Reply authorization requires assignment match (`canReplyToConversation`).
- SSE stream (`api/events`) re-validates session and filters events by grant visibility.
- Owner and Support may supervise broadly by tenant grants.

## Known confidentiality gaps

1. Team-leader compensation privacy is not fully implemented because compensation modules are not implemented yet.
2. WhatsApp attribution historically had gaps; current send path adds human actor fields, but live provider acceptance is still blocked.
3. Compensation visibility policy awaits source-backed approval and the missing requested docx.

## Acceptance gate

| Gate | Status |
| --- | --- |
| Server-side record-level visibility for current CRM domains | PASSED |
| Unauthorized conversation reply rejection | PASSED (unit/service behavior) |
| Private compensation isolation | BLOCKED (compensation module pending) |
