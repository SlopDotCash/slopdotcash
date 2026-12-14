// spec: spec/slopbot/review.md, "Each call is recorded free, and only a Surplus spending denial blocks the route"
import { describe, expect, it } from "vitest";
import { spendResetAt } from "../src/providers/anthropic.vibe";

const body = (resetsAt: string) => ({
  error: {
    type: "invalid_request_error",
    detail: { window: "month", limit_micro: 100, spent_micro: 100, resets_at: resetsAt },
  },
});

describe("spendResetAt", () => {
  it("reads an exact UTC reset instant", () => {
    expect(spendResetAt(400, body("2026-12-30T00:00:00.000Z"))).toBe(Date.parse("2026-12-30T00:00:00.000Z"));
    expect(spendResetAt(400, body("2026-12-30T00:00:00Z"))).toBe(Date.parse("2026-12-30T00:00:00Z"));
  });

  it("refuses a reset instant that is not an exact UTC day and time", () => {
    expect(spendResetAt(400, body("2026-02-30T00:00:00.000Z"))).toBeUndefined();
    expect(spendResetAt(400, body("2026-12-30"))).toBeUndefined();
    expect(spendResetAt(400, body("2026-12-30T09:00:00+09:00"))).toBeUndefined();
  });
});
