// spec/slopbot/valueEvidence.md, "A blob, tree or binary claim counts only when its git object hash matches the bytes read"
import { describe, expect, it } from "vitest";
import { base64Bytes } from "../src/value/proofs/encoding.ts";

describe("base64 spelling that is not canonical", () => {
  it("names no bytes", () => {
    expect(base64Bytes("QQ")).toBeUndefined();
    expect(base64Bytes("QQ==\n")).toBeUndefined();
    expect(base64Bytes("QR==")).toBeUndefined();
  });

  it("still decodes the canonical spelling", () => {
    expect(base64Bytes("QQ==")).toEqual(new Uint8Array([65]));
    expect(base64Bytes("")).toEqual(new Uint8Array([]));
  });
});
