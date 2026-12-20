// spec/security/intake.md, "Only recognized throttling reopens the same draft without a listing"
import { describe, expect, it } from "vitest";
import { rateLimitMessage } from "../src/flows/security/intake.vibe";

describe("rateLimitMessage minute boundary", () => {
  it("uses the singular at exactly 60 seconds", () => {
    expect(rateLimitMessage(60)).toContain("Wait 1 minute,");
    expect(rateLimitMessage(59)).toContain("Wait 1 minute,");
    expect(rateLimitMessage(61)).toContain("Wait 2 minutes,");
    expect(rateLimitMessage(120)).toContain("Wait 2 minutes,");
  });
});
