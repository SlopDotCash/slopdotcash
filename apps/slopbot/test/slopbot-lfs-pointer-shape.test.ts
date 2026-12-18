// spec/slopbot/valueEvidence.md, "A blob, tree or binary claim counts only when its git object hash matches the bytes read"
import { describe, expect, it } from "vitest";
import { isGitLfsPointer } from "../src/value/proofs/encoding.ts";

const bytes = (text: string) => new TextEncoder().encode(text);
const oid = "a".repeat(64);

describe("isGitLfsPointer shape", () => {
  it("accepts a shaped pointer, with or without an extension line", () => {
    expect(isGitLfsPointer(bytes(`version https://git-lfs.github.com/spec/v1\noid sha256:${oid}\nsize 12345\n`))).toBe(true);
    expect(isGitLfsPointer(bytes(`version https://git-lfs.github.com/spec/v1\next-0-https://example.com/ext value\noid sha256:${oid}\nsize 0\n`))).toBe(true);
  });

  it("does not treat a file that merely starts with the version line as a pointer", () => {
    expect(isGitLfsPointer(bytes("version https://git-lfs.github.com/spec/v1\nThis file documents the pointer format.\n"))).toBe(false);
    expect(isGitLfsPointer(bytes(`version https://git-lfs.github.com/spec/v2\noid sha256:${oid}\nsize 1\n`))).toBe(false);
    expect(isGitLfsPointer(bytes("version https://git-lfs.github.com/spec/v1\noid sha256:xyz\nsize 1\n"))).toBe(false);
    expect(isGitLfsPointer(bytes(`version https://git-lfs.github.com/spec/v1\noid sha256:${oid}\n`))).toBe(false);
    expect(isGitLfsPointer(bytes(`version https://git-lfs.github.com/spec/v1\noid sha256:${oid}\nsize 1\nextra prose\n`))).toBe(false);
  });
});
