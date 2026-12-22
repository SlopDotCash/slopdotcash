// spec/settlement/escrow.md, "A vault starts empty with an immutable network, asset, purpose, owner and fee recipient"
import { describe, expect, it } from "vitest";
import { deploymentsOf, fundingProjectOf, monthlyCapAt } from "../src/screens/funding/vault/project.schema.ts";

const project = (padded: boolean) => padded
  ? {
      id: " proj ",
      slug: " proj ",
      reward: {
        kind: " Monthly-Pool ",
        chain: " base ",
        monthlyCapMinor: " 1000000 ",
        monthlyCapDisplay: " $1 ",
        cycleCaps: [{ cycleId: " 2026-12 ", monthlyCapMinor: " 2000000 " }],
        asset: { network: " base ", address: " 0xabc ", decimals: 6 },
      },
      escrow: {
        chain: " base ",
        feeMode: " Deduct-From-Gross ",
        deployments: [
          { network: " base ", vault: " 0xvault ", asset: " 0xabc ", owner: " 0xowner ", kind: " Monthly " },
          { network: " base ", vault: " 0xprize ", asset: " 0xabc ", owner: " 0xowner ", kind: " Prize " },
        ],
      },
    }
  : {
      id: "proj",
      slug: "proj",
      reward: {
        kind: "monthly-pool",
        chain: "base",
        monthlyCapMinor: "1000000",
        monthlyCapDisplay: "$1",
        cycleCaps: [{ cycleId: "2026-12", monthlyCapMinor: "2000000" }],
        asset: { network: "base", address: "0xabc", decimals: 6 },
      },
      escrow: {
        chain: "base",
        feeMode: "deduct-from-gross",
        deployments: [
          { network: "base", vault: "0xvault", asset: "0xabc", owner: "0xowner", kind: "monthly" },
          { network: "base", vault: "0xprize", asset: "0xabc", owner: "0xowner", kind: "prize" },
        ],
      },
    };

describe("funding project recording spelling", () => {
  it("shows a padded project the same as an ordinary one", () => {
    expect(fundingProjectOf(project(true))).toEqual(fundingProjectOf(project(false)));
    expect(deploymentsOf(project(true) as never)).toEqual(deploymentsOf(project(false) as never));
    expect(deploymentsOf(project(false) as never)).toHaveLength(1);
    expect(monthlyCapAt(project(true) as never, 202612 as never)).toBe(2000000n);
    expect(monthlyCapAt(project(true) as never, 202611 as never)).toBe(1000000n);
    expect(monthlyCapAt({ reward: { monthlyCapMinor: " 01000000 " } } as never, 202612 as never)).toBe(1000000n);
  });

  it("still carries no project for an unknown fee mode", () => {
    const unknown = project(true);
    unknown.escrow.feeMode = " Bogus ";
    expect(fundingProjectOf(unknown)).toBeUndefined();
    expect(monthlyCapAt({ reward: { monthlyCapMinor: " 1.5 " } } as never, 202612 as never)).toBe(0n);
  });
});
