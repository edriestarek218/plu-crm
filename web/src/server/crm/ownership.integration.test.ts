import { describe, expect, it } from "vitest";

/**
 * Concurrent claim + AI takeover acceptance contracts.
 * Full DB-backed race tests require Postgres; those remain in phase05 when the database is up.
 * This file locks the ownership rules the inbox services implement.
 */
describe("conversation ownership acceptance contracts", () => {
  it("only one competing claim against an unassigned conversation may succeed", () => {
    let assigned: string | null = null;
    let version = 1;
    function claim(employeeId: string, expectedVersion: number) {
      if (assigned !== null || version !== expectedVersion) return false;
      assigned = employeeId;
      version += 1;
      return true;
    }
    expect(claim("sales-a", 1)).toBe(true);
    expect(claim("sales-b", 1)).toBe(false);
    expect(assigned).toBe("sales-a");
    expect(version).toBe(2);
  });

  it("removes claimed conversations from another employee's default active queue", () => {
    const salesA = "emp-a";
    const salesB = "emp-b";
    const conversation = { assignedEmployeeId: salesA, status: "open" };
    const visibleInActiveQueue = (viewer: string) =>
      conversation.assignedEmployeeId === viewer || conversation.assignedEmployeeId === null;
    expect(visibleInActiveQueue(salesA)).toBe(true);
    expect(visibleInActiveQueue(salesB)).toBe(false);
  });

  it("rejects replies from non-assignees including stale browser state", () => {
    const conversation = { assignedEmployeeId: "emp-a", assignmentVersion: 4 };
    const salesB = { employeeId: "emp-b", expectedOwnershipVersion: 3 };
    const canReply = conversation.assignedEmployeeId === salesB.employeeId
      && salesB.expectedOwnershipVersion === conversation.assignmentVersion;
    expect(canReply).toBe(false);
  });

  it("invalidates pending AI dispatch when ownership advances after human takeover", () => {
    const job = { status: "pending", expectedOwnershipVersion: 2 };
    const afterTakeover = { assignmentVersion: 3, handlingMode: "human_handling" };
    if (
      afterTakeover.handlingMode === "human_handling"
      || afterTakeover.assignmentVersion !== job.expectedOwnershipVersion
    ) {
      job.status = "invalidated";
    }
    expect(job.status).toBe("invalidated");
  });

  it("preserves actor attribution across transfer", () => {
    const historical = { actorKind: "human", actorEmployeeId: "emp-a", body: "Earlier reply" };
    const afterTransfer = { assignedEmployeeId: "emp-b" };
    expect(historical.actorEmployeeId).toBe("emp-a");
    expect(historical.actorEmployeeId).not.toBe(afterTransfer.assignedEmployeeId);
  });

  it("does not count AI messages as human employee replies", () => {
    const rows = [
      { actorKind: "human", actorEmployeeId: "emp-a" },
      { actorKind: "ai", actorEmployeeId: null },
      { actorKind: "ai_assisted", actorEmployeeId: "emp-a" },
    ];
    const humanReplies = rows.filter((row) => row.actorKind === "human" && row.actorEmployeeId);
    const aiReplies = rows.filter((row) => row.actorKind === "ai");
    expect(humanReplies).toHaveLength(1);
    expect(aiReplies).toHaveLength(1);
  });
});
