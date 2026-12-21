import { describe, expect, it } from "vitest";
import { toAmount } from "@repo/settlement/kernels/amounts";
import { projectCoverage } from "../src/screens/home/coverage.ts";

describe("projectCoverage", () => {
  it("uses the read balance whichever duplicate copy comes first", () => {
    const pool = { monthlyPool: true, amount: toAmount(100n) };
    const deployments = [{ network: "base-mainnet", vault: "0xABC" }];
    const read = { network: "base-mainnet", vault: "0xabc", freeBalance: 250n };
    const unread = { network: "base-mainnet", vault: "0xabc", freeBalance: null };
    const networkPays = () => true;
    const readFirst = projectCoverage({ pool, deployments, vaults: [read, unread], networkPays } as never);
    const unreadFirst = projectCoverage({ pool, deployments, vaults: [unread, read], networkPays } as never);
    const unreadOnly = projectCoverage({ pool, deployments, vaults: [unread], networkPays } as never);
    expect(unreadFirst).toEqual(readFirst);
    expect(readFirst).not.toEqual(unreadOnly);
  });
});
