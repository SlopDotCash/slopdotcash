// spec/slopbot/valueEvidence.md, "A blob, tree or binary claim counts only when its git object hash matches the bytes read"
import { describe, expect, it } from "vitest";
import { base64Bytes } from "../src/value/proofs/encoding.ts";

describe("base64 canonical", () => {
  it("refuses a non-canonical spelling", () => {
    expect(base64Bytes("QQ")).toBeUndefined();
    expect(base64Bytes("QR==")).toBeUndefined();
    expect(base64Bytes("QQ=")).toBeUndefined();
  });
  it("still reads canonical base64, wrapped or not", () => {
    expect(base64Bytes("QQ==")).toEqual(new Uint8Array([65]));
    expect(base64Bytes("QQ==\n")).toEqual(new Uint8Array([65]));
    expect(base64Bytes("aGVsbG8=")).toEqual(new TextEncoder().encode("hello"));
  });
});
