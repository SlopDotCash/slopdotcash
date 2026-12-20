// spec/contributor/artifactTransport.md, "Each request carries a credential only at the GitHub authority"
import { describe, expect, it } from "vitest";
import { usefulImageDimensions } from "../src/artifacts/limits.ts";

describe("useful image dimensions", () => {
  it("accepts whole pixels at the minimum", () => {
    expect(usefulImageDimensions(320, 180)).toBe(true);
    expect(usefulImageDimensions(640, 360)).toBe(true);
  });
  it("refuses a fractional or undersized image", () => {
    expect(usefulImageDimensions(320.5, 180.5)).toBe(false);
    expect(usefulImageDimensions(319, 180)).toBe(false);
    expect(usefulImageDimensions(Number.NaN, 180)).toBe(false);
  });
});
