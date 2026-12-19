// spec/fees/feeReport.md, "The report shows the latest 100 rows, finalized live totals per token as decimal strings, 24-hour state counts and each network's target"
import { describe, expect, it } from "vitest";
import { convertedAmount } from "../src/screens/admin/feeReport.ts";
import { rewardNetwork } from "../src/screens/setup/fields/rewardAsset.ts";

describe("convertedAmount", () => {
  const stablecoin = rewardNetwork("base")?.stablecoin;

  it("formats a canonical amount of the reviewed stablecoin", () => {
    expect(stablecoin).toBeDefined();
    expect(convertedAmount("base", stablecoin?.address ?? "", "1500000")).toBe(`1.5 ${stablecoin?.symbol}`);
  });

  it("shows a non-canonical amount as base units instead of throwing or reading it as hex", () => {
    const address = stablecoin?.address ?? "";
    expect(convertedAmount("base", address, "1.5")).toBe(`1.5 base units of token ${address}`);
    expect(convertedAmount("base", address, "0x10")).toBe(`0x10 base units of token ${address}`);
    expect(convertedAmount("base", address, "")).toBe(` base units of token ${address}`);
  });
});
