// spec/slopbot/valueEvidence.md, "A blob, tree or binary claim counts only when its git object hash matches the bytes read"
import { describe, expect, it } from "vitest";
import { isGitLfsPointer } from "../src/value/proofs/encoding.ts";

const encode = (text: string) => new TextEncoder().encode(text);
const oid = "a".repeat(64);

describe("isGitLfsPointer pointer shape", () => {
  it("does not read a file that only starts like a pointer as one", () => {
    expect(isGitLfsPointer(encode("version https://git-lfs.github.com/spec/v1\n"))).toBe(false);
    expect(isGitLfsPointer(encode(`version https://git-lfs.github.com/spec/v1\noid sha256:${oid}\n`))).toBe(false);
    expect(isGitLfsPointer(encode("version https://git-lfs.github.com/spec/v1\nnot a pointer, just prose\n"))).toBe(false);
    expect(isGitLfsPointer(encode(`version https://git-lfs.github.com/spec/v1\noid sha256:${oid}\nsize -1\n`))).toBe(false);
  });

  it("keeps a complete pointer, with or without extension lines", () => {
    expect(isGitLfsPointer(encode(`version https://git-lfs.github.com/spec/v1\noid sha256:${oid}\nsize 12345\n`))).toBe(true);
    expect(isGitLfsPointer(encode(`version https://git-lfs.github.com/spec/v1\next-0-sha256 ${oid}\noid sha256:${oid}\nsize 0\n`))).toBe(true);
    expect(isGitLfsPointer(encode("ordinary text\n"))).toBe(false);
  });
});
