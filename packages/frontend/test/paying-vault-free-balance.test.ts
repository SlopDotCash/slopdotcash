// spec/frontend/projections.md, "Pool funding is Funded, Withdrawn or points only"
import { describe, expect, it } from "vitest";
import { payingVaultFreeMinor } from "../src/kernels/poolFunding.ts";

const deployments = [{ network: "base-mainnet", vault: "0xAbC" }];
const unread = { network: "base-mainnet", vault: "0xabc", freeBalance: null };
const known = { network: "base-mainnet", vault: "0xABC", freeBalance: 250_000_000n };

describe("payingVaultFreeMinor", () => {
  it("counts a known free balance listed after an unread entry for the same vault", () => {
    expect(payingVaultFreeMinor(deployments, [unread, known], () => true)).toBe(250_000_000n);
    expect(payingVaultFreeMinor(deployments, [known, unread], () => true)).toBe(250_000_000n);
  });

  it("still counts the same vault once and reports an unread-only vault as unknown", () => {
    expect(payingVaultFreeMinor(deployments, [known, known], () => true)).toBe(250_000_000n);
    expect(payingVaultFreeMinor(deployments, [unread], () => true)).toBeUndefined();
  });
});
