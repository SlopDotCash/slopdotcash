import { describe, expect, it } from "vitest";
import { reservedMinor } from "../src/program/manifest.ts";

const base = {
  currency: "USDC",
  decimals: 6,
  network: "base",
  snapshotAt: "2026-12-25T00:00:00.000Z",
  assetAddress: "0x833589fcd6edb6e08f4c7c32d4f71b54bda02913",
  deploymentNetwork: "base-mainnet",
};

describe("security reserved minor spelling reading", () => {
  it("reads padded minor amounts as those amounts", () => {
    expect(reservedMinor({ ...base, freeMinor: "100", availableMinor: "30" })).toBe("70");
    expect(reservedMinor({ ...base, freeMinor: " 100 ", availableMinor: " 30 " })).toBe("70");
    expect(reservedMinor({ ...base, freeMinor: " 30 ", availableMinor: "100" })).toBe("0");
    expect(reservedMinor({ ...base, freeMinor: "10.5", availableMinor: "3" })).toBe("10.5");
  });
});
