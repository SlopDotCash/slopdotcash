import { describe, expect, it } from "vitest";
import { transactionOf } from "../src/wallets/owner/evmEvidence.ts";

const hash = `0x${"ab".repeat(32)}`;
const value = { hash, from: `0x${"11".repeat(20)}`, to: null, input: "0x", value: "0x0" };

describe("transactionOf expected hash", () => {
  it("accepts an uppercase spelling of the expected hash", () => {
    expect(transactionOf(value, `0x${"AB".repeat(32)}`)?.from).toBe(value.from);
  });
  it("still accepts the exact hash and rejects a different one", () => {
    expect(transactionOf(value, hash)?.from).toBe(value.from);
    expect(transactionOf(value, `0x${"cd".repeat(32)}`)).toBeUndefined();
  });
});
