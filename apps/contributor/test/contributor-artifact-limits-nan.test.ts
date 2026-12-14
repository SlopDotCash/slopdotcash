// spec/contributor/artifactTransport.md, "Each request carries a credential only at the GitHub authority"
import { describe, expect, it } from "vitest";
import { imageTooSmall, transientHttpStatus, usefulImageDimensions, videoTooSmall } from "../src/artifacts/limits.ts";

describe("artifact limits", () => {
  it("keeps the stated thresholds", () => {
    expect(imageTooSmall(1023)).toBe(true);
    expect(imageTooSmall(1024)).toBe(false);
    expect(videoTooSmall(16383)).toBe(true);
    expect(videoTooSmall(16384)).toBe(false);
    expect(usefulImageDimensions(320, 180)).toBe(true);
    expect(transientHttpStatus(503)).toBe(true);
    expect(transientHttpStatus(404)).toBe(false);
  });

  it("does not read an unmeasurable size as large enough", () => {
    expect(imageTooSmall(Number.NaN)).toBe(true);
    expect(videoTooSmall(Number.NaN)).toBe(true);
    expect(usefulImageDimensions(Number.POSITIVE_INFINITY, Number.POSITIVE_INFINITY)).toBe(false);
    expect(usefulImageDimensions(320.5, 180)).toBe(false);
    expect(transientHttpStatus(500.5)).toBe(false);
  });
});
