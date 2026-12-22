// spec/frontend/feePages.md, "A pay page offers a way to pay only from a record that equals the published terms"
import { describe, expect, it } from "vitest";
import { approveCall, coversApproval, type FeeWay } from "../src/wallets/fee/feeCalls.ts";

const contract = `0x${"2".repeat(40)}`;
const way = { contract, token: `0x${"1".repeat(40)}`, amount: "5" } as unknown as FeeWay;
const otherWay = { contract: `0x${"3".repeat(40)}`, token: way.token, amount: "5" } as unknown as FeeWay;

describe("approval coverage recording spelling", () => {
  it("recognises a padded approve call the same as an ordinary one", () => {
    const call = approveCall(way, 5n);
    expect(coversApproval(way, ` ${call.data} `)).toBe(true);
    expect(coversApproval({ ...way, contract: ` ${contract} ` }, call.data)).toBe(true);
    expect(coversApproval(way, call.data)).toBe(true);
  });

  it("still reads a different contract or a short approval as not covering", () => {
    expect(coversApproval(otherWay, ` ${approveCall(way, 5n).data} `)).toBe(false);
    expect(coversApproval(way, ` ${approveCall(way, 4n).data} `)).toBe(false);
  });
});
