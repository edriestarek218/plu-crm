import { describe, expect, it } from "vitest";
import { fakeAiAdapter, getAiAdapter } from "./ai-handling";

describe("AI handling adapters", () => {
  it("returns the deterministic fake adapter by default", async () => {
    const adapter = getAiAdapter("groq");
    expect(adapter.key).toBe("fake");
    const suggestion = await fakeAiAdapter.generateSuggestion({
      conversationId: "00000000-0000-0000-0000-000000000001",
      latestCustomerMessage: "Need flowers tomorrow",
    });
    expect(suggestion.body).toContain("Need flowers tomorrow");
    expect(suggestion.body.startsWith("[AI suggestion]")).toBe(true);
  });
});
