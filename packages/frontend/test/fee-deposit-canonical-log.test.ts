// spec/frontend/feePages.md, "A deposit is received at canonical inclusion and finished only at finality, and a deposit from the tab blocks another for an hour"
import { describe, expect, it } from "vitest";
import { toEventSelector } from "viem";
import { depositEvents, type FeeWay } from "../src/wallets/fee/feeCalls.ts";
import type { WalletReceipt } from "../src/wallets/owner/evmEvidence.ts";

const heading = "A deposit is received at canonical inclusion and finished only at finality, and a deposit from the tab blocks another for an hour";
const payer = "0x1111111111111111111111111111111111111111";
const item = `0x${"ab".repeat(32)}`;
const way: FeeWay = {
  network: "base",
  chainId: 8453,
  contract: "0x2222222222222222222222222222222222222222",
  token: "0x3333333333333333333333333333333333333333",
  symbol: "USDC",
  decimals: 6,
  amount: "5000000",
  minimumAccepted: "5000000",
  keptTo: "0x4444444444444444444444444444444444444444",
  kind: "stable",
};
const topic = toEventSelector("Deposited(uint256,bytes32,address,address,uint128,address)");
const payerWord = `0x${"0".repeat(24)}${payer.slice(2)}`;
const receiptWith = (log: Partial<WalletReceipt["logs"][number]>): WalletReceipt => ({
  status: "0x1",
  transactionHash: `0x${"cd".repeat(32)}`,
  blockNumber: 100n,
  blockHash: `0x${"ef".repeat(32)}`,
  transactionIndex: 0n,
  logs: [{
    address: way.contract,
    topics: [topic, `0x${"0".repeat(64)}`, item, payerWord],
    data: "0x",
    blockNumber: 100n,
    blockHash: `0x${"ef".repeat(32)}`,
    transactionHash: `0x${"cd".repeat(32)}`,
    logIndex: 0,
    removed: false,
    ...log,
  } as WalletReceipt["logs"][number]],
});

describe("a fee deposit event counts only in the receipt's canonical block", () => {
  it(`accepts the exact event in the receipt block (spec/frontend/feePages.md, "${heading}")`, () => {
    expect(depositEvents(way, item, payer, receiptWith({}))).toHaveLength(1);
  });

  it(`refuses a removed event (spec/frontend/feePages.md, "${heading}")`, () => {
    expect(depositEvents(way, item, payer, receiptWith({ removed: true }))).toHaveLength(0);
  });

  it(`refuses an event from another block (spec/frontend/feePages.md, "${heading}")`, () => {
    expect(depositEvents(way, item, payer, receiptWith({ blockNumber: 99n }))).toHaveLength(0);
    expect(depositEvents(way, item, payer, receiptWith({ blockHash: `0x${"12".repeat(32)}` }))).toHaveLength(0);
  });

  it(`refuses an event from another transaction (spec/frontend/feePages.md, "${heading}")`, () => {
    expect(depositEvents(way, item, payer, receiptWith({ transactionHash: `0x${"34".repeat(32)}` }))).toHaveLength(0);
  });
});
