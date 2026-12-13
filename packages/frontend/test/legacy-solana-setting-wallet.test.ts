import { describe, expect, it } from "vitest";
import { slotOfText } from "../src/wallets/owner/flowSlots.ts";

const legacy = (wallet: string) =>
  JSON.stringify({ version: 1, wallet, cap: "100", enabled: true, decimals: 6, solanaBlockhash: "11111111111111111111111111111111", hash: null });

describe("slotOfText legacy Solana setting", () => {
  it(`refuses a stored setting whose wallet is not a Solana address (spec/frontend/ownerMonthly.md, "Commitment, automatic-payment setting and reserve release each keep one recoverable attempt")`, () => {
    expect(slotOfText(legacy("not an address")).kind).toBe("unreadable");
    expect(slotOfText(legacy("11111111111111111111111111111111")).kind).toBe("owned");
  });
});
