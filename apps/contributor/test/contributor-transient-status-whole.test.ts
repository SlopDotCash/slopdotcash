// spec/contributor/artifactTransport.md, "Each request carries a credential only at the GitHub authority"
import { describe, expect, it } from "vitest";
import { transientHttpStatus } from "../src/artifacts/limits.ts";

describe("transient HTTP status bounds", () => {
  it("reads a fractional status as not transient", () => {
    expect(transientHttpStatus(500.5)).toBe(false);
    expect(transientHttpStatus(408.5)).toBe(false);
    expect(transientHttpStatus(Number.NaN)).toBe(false);
  });
  it("still reads whole transient statuses as transient", () => {
    expect(transientHttpStatus(408)).toBe(true);
    expect(transientHttpStatus(429)).toBe(true);
    expect(transientHttpStatus(503)).toBe(true);
    expect(transientHttpStatus(404)).toBe(false);
  });
});
