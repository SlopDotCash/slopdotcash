// spec/frontend/projections.md, "Free funds show how many whole months of the current amount they cover"
import { describe, expect, it } from "vitest";
import { toAmount } from "@repo/settlement/kernels/amounts";
import { pointsOnly } from "../src/screens/home/fixtures.ts";
import { projectCoverage } from "../src/screens/home/promise.ts";

describe("project coverage with a duplicate vault", () => {
  it("uses the read balance whichever copy comes first", () => {
    const pool = { ...pointsOnly, amount: toAmount(100n) };
    const deployments = [{ network: "base-mainnet", vault: "0xABC" }];
    const read = { network: "base-mainnet", vault: "0xabc", freeBalance: 250n };
    const unread = { network: "base-mainnet", vault: "0xabc", freeBalance: null };
    const networkPays = () => true;
    const readFirst = projectCoverage({ pool, deployments, vaults: [read, unread], networkPays });
    const unreadFirst = projectCoverage({ pool, deployments, vaults: [unread, read], networkPays });
    const unreadOnly = projectCoverage({ pool, deployments, vaults: [unread], networkPays });
    expect(unreadFirst).toEqual(readFirst);
    expect(readFirst).not.toEqual(unreadOnly);
  });
});
