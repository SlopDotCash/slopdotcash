// spec/frontend/feePages.md, "Story: Pay a refundable deposit for a pull request or a private report from any wallet"
import { describe, expect, it } from "vitest";
import { decodeBase64Bytes } from "../src/wallets/fee/solanaFeeHelpers.ts";

describe("base64 recording spelling", () => {
  it("decodes base64url and unpadded bytes the same as ordinary base64", () => {
    expect(decodeBase64Bytes("-_8")).toEqual(decodeBase64Bytes("+/8="));
    expect(decodeBase64Bytes(" -_8= ")).toEqual(new Uint8Array([251, 255]));
    expect(decodeBase64Bytes("+/8=")).toEqual(new Uint8Array([251, 255]));
  });

  it("still decodes text that is not base64 to no bytes", () => {
    expect(decodeBase64Bytes("!!!")).toEqual(new Uint8Array(0));
    expect(decodeBase64Bytes("A")).toEqual(new Uint8Array(0));
  });
});
