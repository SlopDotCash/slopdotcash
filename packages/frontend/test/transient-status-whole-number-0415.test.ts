// spec/frontend/requests.md, "Loading, empty, stale, denied, invalid and unavailable remain distinct"
import { describe, expect, it } from "vitest";
import { transientHttpStatus } from "../src/platform/status.ts";

describe("transient HTTP status", () => {
  it("reads a whole server status and the network failure as transient", () => {
    expect(transientHttpStatus(0)).toBe(true);
    expect(transientHttpStatus(500)).toBe(true);
    expect(transientHttpStatus(503)).toBe(true);
  });

  it("does not read a fractional, infinite or client status as transient", () => {
    expect(transientHttpStatus(500.5)).toBe(false);
    expect(transientHttpStatus(Number.POSITIVE_INFINITY)).toBe(false);
    expect(transientHttpStatus(Number.NaN)).toBe(false);
    expect(transientHttpStatus(404)).toBe(false);
    expect(transientHttpStatus(200)).toBe(false);
  });
});
