// spec/frontend/directBountyPrompt.md, "A wallet prompt starts only after an atomic storage write owns its nonce"
import { describe, expect, it } from "vitest";
import { quantityOf, readJournal } from "../../src/wallets/bounty/records.ts";

const payer = "0x00000000000000000000000000000000000000a1";
const entry = (nonce: string) => ({
  transaction: { from: payer, to: payer, value: "0x0", data: "0x", chainId: "0x2105", nonce },
  hash: null,
});

describe("saved direct bounty journal", () => {
  it("reads a canonical hex nonce journal", () => {
    expect(readJournal(JSON.stringify({ "0x7": entry("0x7") }), payer).kind).toBe("read");
    expect(quantityOf("0x7")).toBe(7n);
    expect(quantityOf("0x0")).toBe(0n);
  });

  it("refuses a padded or uppercase-prefix spelling of the same nonce", () => {
    // "0x07" and "0X7" are the same nonce as "0x7"; accepting them lets one
    // nonce own two journal entries under two different keys.
    expect(readJournal(JSON.stringify({ "0x7": entry("0x7"), "0x07": entry("0x07") }), payer).kind).toBe("unreadable");
    expect(quantityOf("0x07")).toBeUndefined();
    expect(quantityOf("0X7")).toBeUndefined();
    expect(quantityOf("0x00")).toBeUndefined();
  });
});
