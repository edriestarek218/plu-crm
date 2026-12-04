import { TECHNICAL_ROLE, type Session } from "@/server/access";

// Service-level fixtures supply the authenticated principal directly.
export function technicalSession(member: Session): Session {
  return { ...member, roles: [TECHNICAL_ROLE], grants: ["studio:read", "studio:write", "formula:publish", "finance.calculations:configure"] };
}
