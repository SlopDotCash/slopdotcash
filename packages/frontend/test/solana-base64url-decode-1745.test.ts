// spec/frontend/feePages.md, "Story: Pay a refundable deposit for a pull request or a private report from any wallet"
import { describe, expect, it } from "vitest";
import { decodeBase64Bytes } from "../src/wallets/fee/solanaFeeHelpers.ts";

describe("solana transaction bytes", () => {
  it("decodes the URL-safe spelling to the same bytes", () => {
    expect(decodeBase64Bytes("-_8")).toEqual(new Uint8Array([251, 255]));
  });
  it("still decodes the standard spelling and refuses non-base64", () => {
    expect(decodeBase64Bytes("+/8=")).toEqual(new Uint8Array([251, 255]));
    expect(decodeBase64Bytes("!")).toEqual(new Uint8Array(0));
  });
});
