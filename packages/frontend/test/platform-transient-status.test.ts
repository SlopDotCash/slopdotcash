// spec/frontend/requests.md, "Loading, empty, stale, denied, invalid and unavailable remain distinct"
import { describe, expect, it } from "vitest";
import { transientHttpStatus } from "../src/platform/status.ts";

describe("transient HTTP status", () => {
  it("rejects non-finite and fractional statuses", () => {
    expect(transientHttpStatus(Number.NaN)).toBe(false);
    expect(transientHttpStatus(Number.POSITIVE_INFINITY)).toBe(false);
    expect(transientHttpStatus(500.5)).toBe(false);
    expect(transientHttpStatus(550.25)).toBe(false);
    expect(transientHttpStatus(600)).toBe(false);
    expect(transientHttpStatus(0)).toBe(true);
    expect(transientHttpStatus(503)).toBe(true);
    expect(transientHttpStatus(404)).toBe(false);
  });
});
