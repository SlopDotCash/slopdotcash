// spec/contributor/runEvidence.md, "The same local run resumes its own server record and bounded exact upload"
import { describe, expect, it } from "vitest";
import { declaredDigest, validGitSha, validSha256 } from "../src/runs/validation.ts";

const sha256 = "0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef";
const gitSha = "0123456789abcdef0123456789abcdef01234567";

describe("run digest recording spelling", () => {
  it("names a capitalised run digest the same as an ordinary one", () => {
    expect(validSha256(sha256.toUpperCase())).toBe(true);
    expect(validGitSha(gitSha.toUpperCase())).toBe(true);
    expect(declaredDigest(` SHA-256=${sha256.toUpperCase()} `)).toBe(sha256);
  });

  it("still names an ordinary run digest as before", () => {
    expect(validSha256(sha256)).toBe(true);
    expect(validGitSha(gitSha)).toBe(true);
    expect(declaredDigest(`sha-256=${sha256}`)).toBe(sha256);
    expect(validSha256("not-a-digest")).toBe(false);
    expect(validGitSha("not-a-commit")).toBe(false);
    expect(declaredDigest(undefined)).toBeUndefined();
    expect(declaredDigest("sha-256=short")).toBeUndefined();
  });
});
