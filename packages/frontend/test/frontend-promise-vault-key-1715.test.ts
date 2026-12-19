// spec/frontend/projections.md, "An owner's honor-system promise shows this month's amount as promised, never as vault-backed"
import { describe, expect, it } from "vitest";
import { projectPromise } from "../src/screens/home/promise.ts";

describe("project promise vault reads", () => {
  it("matches a recorded deployment to its read vault however either is spelled", () => {
    const promise = projectPromise({
      pool: { read: "PoolCurrent" } as never,
      honorSystem: true,
      deployments: [{ network: " Base-Mainnet ", vault: " 0xABC " }],
      vaults: [{ network: "base-mainnet", vault: "0xabc", freeBalance: 0n }],
      networkPays: () => true,
    } as never);
    expect(promise.vaultUnread).toBe(false);
  });
});
