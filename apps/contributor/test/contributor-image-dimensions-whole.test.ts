// spec/contributor/artifactTransport.md, "Each request carries a credential only at the GitHub authority"
import { describe, expect, it } from "vitest";
import { usefulImageDimensions } from "../src/artifacts/limits.ts";

describe("image dimensions whole", () => {
  it("a fractional dimension is not a useful image", () => {
    expect(usefulImageDimensions(320.5, 180)).toBe(false);
    expect(usefulImageDimensions(320, 180.5)).toBe(false);
  });
  it("whole dimensions still count", () => {
    expect(usefulImageDimensions(320, 180)).toBe(true);
    expect(usefulImageDimensions(319, 180)).toBe(false);
  });
});
