// spec/frontend/feePages.md, "A pay page offers a way to pay only from a record that equals the published terms"
import { describe, expect, it } from "vitest";
import { toEventSelector } from "viem";
import { depositEvents, type FeeWay } from "../src/wallets/fee/feeCalls.ts";

const contract = `0x${"2".repeat(40)}`;
const payer = `0x${"3".repeat(40)}`;
const item = `0x${"a".repeat(64)}`;
const topic = toEventSelector("Deposited(uint256,bytes32,address,address,uint128,address)");
const log = {
  address: contract,
  topics: [topic, `0x${"0".repeat(64)}`, item, `0x${payer.slice(2).padStart(64, "0")}`],
  data: "0x",
};
const receipt = { logs: [log] } as unknown as Parameters<typeof depositEvents>[3];
const way = { contract } as unknown as FeeWay;

describe("deposit event recording spelling", () => {
  it("finds the event for a padded contract, item and payer the same as ordinary ones", () => {
    expect(depositEvents({ ...way, contract: ` ${contract} ` }, ` ${item} `, ` ${payer} `, receipt)).toHaveLength(1);
    expect(depositEvents(way, item, payer, receipt)).toHaveLength(1);
  });

  it("still does not find an event for a different item", () => {
    expect(depositEvents(way, ` 0x${"b".repeat(64)} `, payer, receipt)).toHaveLength(0);
    expect(depositEvents(way, item, ` 0x${"4".repeat(40)} `, receipt)).toHaveLength(0);
  });
});
