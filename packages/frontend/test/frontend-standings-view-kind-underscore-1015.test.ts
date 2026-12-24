import { describe, expect, it } from "vitest";
import { globalStandings } from "../src/projections/standings.ts";

const actor = (id: string, login: string) => ({ id, login, avatarUrl: `https://avatars.githubusercontent.com/${login}?size=96`, url: `https://github.com/${login}`, kind: "User" });
const standings = (kind: string) =>
  globalStandings({
    snapshot: { ledger: [], penalties: [], leaders: [] },
    registry: { registered: [], targets: [], projects: [] },
    projects: [],
    views: [
      { kind, leaders: [{ actor: actor("1", "alice"), usage: { relevantTokens: 0 }, projectedMinor: 500n }] },
      { kind: "external-prize-share", leaders: [{ actor: actor("3", "carol"), usage: { relevantTokens: 0 }, projectedMinor: 900n }] },
    ],
    cycles: [{ projectId: "engine", cycleId: "2026-11", contributors: [{ actor: { id: "2", login: "bob" }, score: 0, state: "excluded", paidMinor: "700" }] }],
  } as never);

describe("a monthly pool view kind recorded with underscores", () => {
  it("still projects its leaders", () => {
    for (const rows of [standings("monthly_pool"), standings("monthly-pool")]) {
      expect(rows.find((row) => row.actor.login === "alice")?.projectedMinor).toBe(500n);
      expect(rows.find((row) => row.actor.login === "carol")).toBeUndefined();
    }
    expect(standings("monthly_pools").find((row) => row.actor.login === "alice")).toBeUndefined();
  });
});
