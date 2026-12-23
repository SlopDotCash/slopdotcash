// spec/frontend/projections.md, "Monthly and lifetime standings sum the same accepted-work history"
import { describe, expect, it } from "vitest";
import { globalStandings } from "../src/projections/standings.ts";
const actor = (id: string, login: string) => ({ id, login, avatarUrl: `https://avatars.githubusercontent.com/${login}?size=96`, url: `https://github.com/${login}`, kind: "User" });
const standings = (kind: string, state: string) =>
  globalStandings({
    snapshot: { ledger: [], penalties: [], leaders: [] },
    registry: { registered: [], targets: [], projects: [] },
    projects: [],
    views: [
      { kind, leaders: [{ actor: actor("1", "alice"), usage: { relevantTokens: 0 }, projectedMinor: 500n }] },
      { kind: "external-prize-share", leaders: [{ actor: actor("3", "carol"), usage: { relevantTokens: 0 }, projectedMinor: 900n }] },
    ],
    cycles: [{ projectId: "engine", cycleId: "2026-11", contributors: [{ actor: { id: "2", login: "bob" }, score: 0, state, paidMinor: "700" }] }],
  } as never);
describe("monthly pool view and excluded row recorded padded", () => {
  it("still projects the pool leader and leaves the excluded row's project uncounted", () => {
    for (const rows of [standings(" Monthly-Pool ", " Excluded "), standings("monthly-pool", "excluded")]) {
      expect(rows.find((row) => row.actor.login === "alice")?.projectedMinor).toBe(500n);
      const bob = rows.find((row) => row.actor.login === "bob");
      expect(bob?.paidMinor).toBe(700n);
      expect(bob?.projects).toBe(0);
      expect(bob?.cycles).toBe(0);
      expect(rows.find((row) => row.actor.login === "carol")).toBeUndefined();
    }
  });
  it("still projects nothing for another view kind and counts a non-excluded row", () => {
    expect(standings("monthly-pools", "excluded").find((row) => row.actor.login === "alice")).toBeUndefined();
    const bob = standings("monthly-pool", "included").find((row) => row.actor.login === "bob");
    expect(bob?.projects).toBe(1);
    expect(bob?.cycles).toBe(1);
  });
});
