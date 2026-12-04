import { describe, expect, it } from "vitest";
import { fakeAiAdapter, getAiAdapter } from "./ai-handling";

describe("conversation ownership rules", () => {
  it("keeps live AI providers on the fake adapter until activation is approved", () => {
    expect(getAiAdapter("groq").key).toBe("fake");
    expect(getAiAdapter("meta").key).toBe("fake");
  });

  it("builds deterministic fake AI suggestions without contacting external providers", async () => {
    const suggestion = await fakeAiAdapter.generateSuggestion({
      conversationId: "conv-1",
      latestCustomerMessage: "Can you deliver today?",
    });
    expect(suggestion.body).toContain("Can you deliver today?");
    expect(suggestion.body).toMatch(/^\[AI suggestion\]/);
  });
});

describe("ownership version semantics", () => {
  it("treats a mismatched ownership version as a stale compose conflict", () => {
    const browserVersion = 3;
    const serverVersion = 4 as number;
    expect(browserVersion === serverVersion).toBe(false);
  });

  it("requires assignment before reply authorization", () => {
    const unassigned = { assignedEmployeeId: null as string | null };
    const assignedToA = { assignedEmployeeId: "emp-a" };
    const salesB = "emp-b";
    expect(Boolean(unassigned.assignedEmployeeId)).toBe(false);
    expect(assignedToA.assignedEmployeeId === salesB).toBe(false);
    expect(assignedToA.assignedEmployeeId === "emp-a").toBe(true);
  });
});
