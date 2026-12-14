// spec/contributor/runEvidence.md, "The same local run resumes its own server record and bounded exact upload"
import { describe, expect, it } from "vitest";
import { declaredDigest } from "../src/runs/validation.ts";

describe("contributor declared digest", () => {
  it("a digest label in another case still names its digest", () => {
    const hex = "a".repeat(64);
    expect(declaredDigest(`SHA-256=${hex}`)).toBe(hex);
    expect(declaredDigest(`Sha-256=${hex}`)).toBe(hex);
    expect(declaredDigest(`sha-256=${"AB".repeat(32)}`)).toBe("ab".repeat(32));
    expect(declaredDigest(`sha-512=${hex}`)).toBeUndefined();
  });
});
