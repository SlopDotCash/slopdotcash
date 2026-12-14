// spec/frontend/projections.md, "Monthly and lifetime standings sum the same accepted-work history"
import { describe, expect, it } from "vitest";
import { globalStandings, type GlobalRequest } from "../src/projections/standings.ts";

const request = (paidMinor: string): GlobalRequest =>
  ({
    snapshot: { ledger: [], penalties: [], leaders: [] },
    registry: {
      registered: [{ id: "octo/engine", aliases: [], projectId: "engine" }],
      targets: [],
      projects: [{ id: "engine", skillSourcePath: "skills/engine" }],
    },
    projects: [
      {
        id: "engine",
        rewardStartAt: "2026-09-01T00:00:00.000Z",
        repositories: [{ id: "octo/engine" }],
        payoutExclusions: [],
        reward: { kind: "external-prize-share", feeBasisPoints: 1000 },
      },
    ],
    views: [],
    cycles: [
      {
        projectId: "engine",
        cycleId: "2026-10",
        contributors: [{ actor: { id: "U_alice", login: "alice" }, score: 10, state: "paid", paidMinor }],
      },
    ],
  }) as unknown as GlobalRequest;

describe("globalStandings closed cycle paid amounts", () => {
  it('sums a canonical paid amount into the lifetime standing (spec/frontend/projections.md, "Monthly and lifetime standings sum the same accepted-work history")', () => {
    expect(globalStandings(request("200000000"))[0]?.paidMinor).toBe(200_000_000n);
  });

  it('refuses a paid amount that is not a canonical base-unit amount instead of crashing or miscounting it (spec/frontend/projections.md, "Monthly and lifetime standings sum the same accepted-work history")', () => {
    for (const paidMinor of ["12.5", "1e3", "", "0x10", "-100", "007"]) {
      expect(() => globalStandings(request(paidMinor))).toThrow(RangeError);
    }
  });
});
