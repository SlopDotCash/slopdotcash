// spec/frontend/feePages.md, "A pay page offers a way to pay only from a record that equals the published terms"
import { describe, expect, it } from "vitest";
import { isSolanaRecordAddress } from "../src/wallets/fee/feeCalls.ts";

const address = "1".repeat(32);

describe("Solana record address recording spelling", () => {
  it("recognises a padded address the same as an ordinary one", () => {
    expect(isSolanaRecordAddress(` ${address} `)).toBe(true);
    expect(isSolanaRecordAddress(address)).toBe(true);
  });

  it("still reads a non-address as no address", () => {
    expect(isSolanaRecordAddress(" not-an-address ")).toBe(false);
    expect(isSolanaRecordAddress("   ")).toBe(false);
  });
});
