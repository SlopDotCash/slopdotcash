import { describe, expect, it } from "vitest";
import { reservedMinor, type ProgramFundsView } from "../src/program/manifest.ts";

const funds = (freeMinor: string, availableMinor: string): ProgramFundsView => ({
  currency: "USDC", decimals: 6, network: "base", freeMinor, snapshotAt: "2026-12-16T00:00:00.000Z",
  availableMinor, assetAddress: "0x833589fcd6edb6e08f4c7c32d4f71b54bda02913", deploymentNetwork: "base-mainnet",
});

describe("reserved minor units", () => {
  it("malformed balances reserve nothing instead of echoing the free balance", () => {
    expect(reservedMinor(funds("0x10", "4"))).toBe("0");
    expect(reservedMinor(funds("10", "4.5"))).toBe("0");
    expect(reservedMinor(funds("10", "4"))).toBe("6");
    expect(reservedMinor(funds("4", "10"))).toBe("0");
  });
});
