// spec/settlement/treasuryPools.md, "One report a month shows every pool, what the treasury paid, what outsiders paid and what was awarded and claimed"
import { describe, expect, it } from "vitest";
import { parseTreasuryRegistry, reportProjects } from "../src/kernels/treasuryReport.ts";

const treasury = `0x${"a".repeat(40)}`;
const insider = `0x${"b".repeat(40)}`;
const registry = {
  schemaVersion: "1",
  firstMonth: "2026-11",
  treasury: [treasury],
  teamWallets: [],
  pools: [{ projectId: "alpha", team: false, basis: "outside-match", fromMonth: "2026-12", throughMonth: null, insiders: [insider] }],
};

describe("treasury registry recording spelling", () => {
  it("names a padded treasury registry the same as an ordinary one", () => {
    const padded = {
      schemaVersion: " 1 ",
      firstMonth: " 2026-11 ",
      treasury: [` ${treasury.toUpperCase()} `],
      teamWallets: [],
      pools: [{ projectId: " ALPHA ", team: false, basis: " Outside-Match ", fromMonth: " 2026-12 ", throughMonth: null, insiders: [` ${insider.toUpperCase()} `] }],
    };
    expect(parseTreasuryRegistry(padded)).toEqual(parseTreasuryRegistry(registry));
    expect(reportProjects(parseTreasuryRegistry(registry), {
      schema: " SLOP-POOL-FUNDING-V1 ",
      projects: [{ projectId: " Beta " }, { projectId: "alpha" }],
    })).toEqual(["alpha", "beta"]);
  });

  it("still names an ordinary treasury registry as before", () => {
    expect(parseTreasuryRegistry(registry).pools[0].project).toBe("alpha");
    expect(() => parseTreasuryRegistry({ ...registry, treasury: ["not a wallet"] })).toThrow(RangeError);
  });
});
