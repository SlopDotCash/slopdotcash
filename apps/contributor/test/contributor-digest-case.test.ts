// spec/contributor/runEvidence.md, "The same local run resumes its own server record and bounded exact upload"
import { describe, expect, it } from "vitest";
import { declaredDigest } from "../src/runs/validation.ts";

const hex = "0123456789abcdef".repeat(4);

describe("declared trace digest", () => {
  it("reads the algorithm and hex in either case as the canonical lowercase digest", () => {
    expect(declaredDigest(`sha-256=${hex}`)).toBe(hex);
    expect(declaredDigest(`SHA-256=${hex.toUpperCase()}`)).toBe(hex);
    expect(declaredDigest(`Sha-256=${hex}`)).toBe(hex);
  });

  it("still refuses another algorithm, a short digest and non-hex text", () => {
    expect(declaredDigest(`sha-512=${hex}`)).toBeUndefined();
    expect(declaredDigest(`sha-256=${hex.slice(1)}`)).toBeUndefined();
    expect(declaredDigest(`sha-256=${"g".repeat(64)}`)).toBeUndefined();
    expect(declaredDigest(undefined)).toBeUndefined();
  });
});
