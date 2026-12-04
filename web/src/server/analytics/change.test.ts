import { describe, expect, it } from "vitest";
import { describeChange } from "./change";

describe("describeChange", () => {
  it("never invents growth from a zero baseline", () => {
    for (const current of [0, 5]) {
      const change = describeChange(current, 0);
      expect(change.label).toBe("n/a");
      expect(change.direction).toBe("none");
    }
  });

  it("returns n/a when no comparison exists", () => {
    expect(describeChange(3, null).label).toBe("n/a");
    expect(describeChange(3, undefined).direction).toBe("none");
  });

  it("computes a percentage with a nonzero denominator", () => {
    expect(describeChange(15, 10)).toMatchObject({ label: "+50%", direction: "up" });
    expect(describeChange(5, 10)).toMatchObject({ label: "−50%", direction: "down" });
    expect(describeChange(10, 10)).toMatchObject({ label: "0%", direction: "flat" });
  });
});
