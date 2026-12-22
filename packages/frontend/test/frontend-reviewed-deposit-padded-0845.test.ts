// spec/frontend/feePages.md, "A pay page offers a way to pay only from a record that equals the published terms"
import { describe, expect, it } from "vitest";
import { encodeAbiParameters } from "viem";
import { reviewedDeposit, type FeeWay } from "../src/wallets/fee/feeCalls.ts";

const token = `0x${"1".repeat(40)}`;
const keptTo = `0x${"3".repeat(40)}`;
const way = { token, amount: "5", keptTo } as unknown as FeeWay;
const data = encodeAbiParameters([{ type: "address" }, { type: "uint128" }, { type: "address" }], [token as `0x${string}`, 5n, keptTo as `0x${string}`]);
const event = { address: token, topics: [], data } as unknown as Parameters<typeof reviewedDeposit>[1][number];

describe("reviewed deposit recording spelling", () => {
  it("recognises a padded way and event data the same as ordinary ones", () => {
    const paddedWay = { ...way, token: ` ${token} `, amount: " 5 ", keptTo: ` ${keptTo} ` } as unknown as FeeWay;
    expect(reviewedDeposit(paddedWay, [{ ...event, data: ` ${data} ` }])).toBe(true);
    expect(reviewedDeposit(way, [event])).toBe(true);
  });

  it("still reads an event kept to a different address as not matching", () => {
    const other = encodeAbiParameters([{ type: "address" }, { type: "uint128" }, { type: "address" }], [token as `0x${string}`, 5n, `0x${"9".repeat(40)}` as `0x${string}`]);
    expect(reviewedDeposit(way, [{ ...event, data: ` ${other} ` }])).toBe(false);
  });
});
