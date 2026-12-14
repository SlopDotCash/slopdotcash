// spec/slopbot/valueEvidence.md, "A blob, tree or binary claim counts only when its git object hash matches the bytes read"
import { describe, expect, it } from "vitest";
import { base64Bytes } from "../src/value/proofs/encoding.ts";

describe("base64Bytes", () => {
  it("reads the canonical spelling of a byte string", () => {
    expect(base64Bytes("QQ==")).toEqual(new Uint8Array([65]));
    expect(base64Bytes("QUE=")).toEqual(new Uint8Array([65, 65]));
    expect(base64Bytes("QUFB")).toEqual(new Uint8Array([65, 65, 65]));
    expect(base64Bytes("")).toEqual(new Uint8Array());
  });

  it("refuses a non-canonical spelling of the same bytes", () => {
    for (const text of ["QR==", "QUF=", "QQ", "QUE", "Q Q==", "QQ==\n", "QQ==QQ=="]) {
      expect(base64Bytes(text), text).toBeUndefined();
    }
  });
});
