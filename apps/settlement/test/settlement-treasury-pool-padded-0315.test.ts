// spec/settlement/treasuryPools.md, "One report a month shows every pool, what the treasury paid, what outsiders paid and what was awarded and claimed"
import { describe, expect, it } from "vitest";
import { parseTreasuryRegistry, reportProjects } from "../src/kernels/treasuryReport.ts";

const WALLET = "0x00000000000000000000000000000000000000aa";
const registry = (projectId: string, wallet: string, month: string) => parseTreasuryRegistry({
  schemaVersion: "1",
  firstMonth: month,
  treasury: [wallet],
  teamWallets: [],
  pools: [{ projectId, team: false, basis: "outside-match", fromMonth: month, throughMonth: null, insiders: [] }],
});

describe("treasury pool recording spelling", () => {
  it("names a padded treasury pool the same as an ordinary one", () => {
    const padded = registry(" Alpha ", ` ${WALLET.toUpperCase()} `, " 2026-01 ");
    expect(padded).toEqual(registry("alpha", WALLET, "2026-01"));
    expect(reportProjects(padded, { schema: "slop-pool-funding-v1", projects: [{ projectId: " Beta " }] })).toEqual(["alpha", "beta"]);
  });

  it("still names an ordinary treasury pool as before", () => {
    expect(registry("alpha", WALLET, "2026-01").pools[0]?.project).toBe("alpha");
    expect(() => registry("not a project", WALLET, "2026-01")).toThrow(RangeError);
  });
});
