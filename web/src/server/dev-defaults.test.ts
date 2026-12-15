import { describe, expect, it } from "vitest";
import { DEV_AUTH_SECRET, appPasswordFallbackAllowed, authSecret } from "./dev-defaults";

const strong = "a-real-secret-that-is-long-enough-123456";

describe("production secrets", () => {
  it("refuses a missing, short or default AUTH_SECRET in production", () => {
    expect(() => authSecret({ NODE_ENV: "production" })).toThrow("AUTH_SECRET");
    expect(() => authSecret({ NODE_ENV: "production", AUTH_SECRET: "short" })).toThrow("AUTH_SECRET");
    expect(() => authSecret({ NODE_ENV: "production", AUTH_SECRET: DEV_AUTH_SECRET })).toThrow("AUTH_SECRET");
    expect(authSecret({ NODE_ENV: "production", AUTH_SECRET: strong })).toBe(strong);
  });

  it("allows the development secret outside production, during the build, or when explicitly allowed", () => {
    expect(authSecret({ NODE_ENV: "development" })).toBe(DEV_AUTH_SECRET);
    expect(authSecret({ NODE_ENV: "production", NEXT_PHASE: "phase-production-build" })).toBe(DEV_AUTH_SECRET);
    expect(authSecret({ NODE_ENV: "production", PLU_ALLOW_DEV_SECRETS: "true" })).toBe(DEV_AUTH_SECRET);
  });

  it("allows the derived plu_app development password only when development secrets are allowed", () => {
    expect(appPasswordFallbackAllowed({ NODE_ENV: "production" })).toBe(false);
    expect(appPasswordFallbackAllowed({ NODE_ENV: "production", PLU_ALLOW_DEV_SECRETS: "true" })).toBe(true);
    expect(appPasswordFallbackAllowed({ NODE_ENV: "test" })).toBe(true);
  });
});
