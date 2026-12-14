// spec/slopbot/valueEvidence.md, "A blob, tree or binary claim counts only when its git object hash matches the bytes read"
import { describe, expect, it } from "vitest";
import { base64Bytes } from "../src/value/proofs/encoding.ts";

const citation = `spec/slopbot/valueEvidence.md, "A blob, tree or binary claim counts only when its git object hash matches the bytes read"`

describe("base64Bytes", () => {
  it(`reads proof bytes only from canonical base64 (${citation})`, () => {
    expect(["QQ==", "QUE=", "QUFB"].map((text) => base64Bytes(text)?.length)).toEqual([1, 2, 3]);
    expect(["QR==", "QUF=", "QQ", "Q Q==", "QQ==="].map((text) => base64Bytes(text))).toEqual([undefined, undefined, undefined, undefined, undefined]);
  })
})
