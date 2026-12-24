import { describe, expect, it } from "vitest";
import { awaitingApproval } from "../src/screens/cycles/labels.ts";

const nowMs = Date.parse("2026-01-02T00:00:00.000Z");
const reviewEndsAt = "2026-01-01T00:00:00.000Z";

describe("awaiting approval", () => {
  it("treats a blank approvedAt as not yet approved", () => {
    expect(awaitingApproval({ state: "review", approvedAt: "   ", reviewEndsAt }, nowMs)).toBe(true);
  });
  it("keeps ordinary records unchanged", () => {
    expect(awaitingApproval({ state: "review", approvedAt: null, reviewEndsAt }, nowMs)).toBe(true);
    expect(awaitingApproval({ state: "review", approvedAt: "2026-01-01T12:00:00.000Z", reviewEndsAt }, nowMs)).toBe(false);
  });
});
