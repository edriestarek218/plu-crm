import { describe, expect, it } from "vitest";
import { hasGrant, type Session } from "./access";

const owner: Session = {
  userId: "00000000-0000-0000-0000-000000000001",
  email: "owner@example.test",
  name: "Owner",
  roles: ["owner"],
  organizationId: "00000000-0000-0000-0000-0000000000aa",
  organizationName: "Test",
  synthetic: true,
  grants: ["crm.leads:read"],
};

describe("hasGrant", () => {
  it("grants nothing until the temporary password is changed", () => {
    expect(hasGrant({ ...owner, mustChangePassword: true }, "crm.leads", "read")).toBe(false);
    expect(hasGrant({ ...owner, mustChangePassword: false }, "crm.leads", "read")).toBe(true);
    expect(hasGrant(owner, "crm.leads", "read")).toBe(true);
  });
});
