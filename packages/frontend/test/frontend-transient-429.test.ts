import { describe, expect, it } from "vitest";
import { transientHttpStatus } from "../src/platform/status.ts";

describe("transient http status", () => {
  it("treats a rate limit and a request timeout as transient", () => {
    expect(transientHttpStatus(429)).toBe(true);
    expect(transientHttpStatus(408)).toBe(true);
    expect(transientHttpStatus(404)).toBe(false);
    expect(transientHttpStatus(503)).toBe(true);
    expect(transientHttpStatus(0)).toBe(true);
  });
});
