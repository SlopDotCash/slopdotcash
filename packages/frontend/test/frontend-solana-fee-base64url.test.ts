// spec/frontend/feePages.md, "Story: Pay a refundable deposit for a pull request or a private report from any wallet"
import { describe, expect, it } from "vitest";
import { decodeBase64Bytes } from "../src/wallets/fee/solanaFeeHelpers.ts";

describe("Solana fee base64 bytes", () => {
  it("reads a transaction written in base64url, padded or not", () => {
    expect([...decodeBase64Bytes("-_--")]).toEqual([251, 255, 190]);
    expect([...decodeBase64Bytes("+/++")]).toEqual([251, 255, 190]);
    expect([...decodeBase64Bytes("QQ")]).toEqual([65]);
    expect([...decodeBase64Bytes("QQ==")]).toEqual([65]);
    expect([...decodeBase64Bytes("not base64!")]).toEqual([]);
  });
});
