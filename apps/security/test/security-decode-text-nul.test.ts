// spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries"
import { describe, expect, it } from "vitest";
import { decodeText } from "../src/scanner/inspect/includes.ts";

describe('decodeText NUL rejection (spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries")', () => {
  it("rejects a NUL byte anywhere in the file, not only in the first 8192 bytes", () => {
    const padded = new Uint8Array(8192).fill(0x61);
    expect(decodeText(new Uint8Array([0x61, 0x00, 0x62]))).toBeNull();
    expect(decodeText(new Uint8Array([...padded, 0x00, 0x62]))).toBeNull();
    expect(decodeText(new Uint8Array([...padded, 0x62, 0x00]))).toBeNull();
  });

  it("still decodes plain and long NUL-free UTF-8 text", () => {
    expect(decodeText(new TextEncoder().encode("hello\n"))).toBe("hello\n");
    const long = "a".repeat(16384);
    expect(decodeText(new TextEncoder().encode(long))).toBe(long);
    expect(decodeText(new Uint8Array())).toBe("");
  });
});
