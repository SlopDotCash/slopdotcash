// spec/frontend/views.md, "A People row shows the member login, and links only when no census or member entry conflicts"; spec/frontend/views.md, "A profile login resolves through membership, current actors, directory and journal in that order, and any current source vetoes a stale login"
import type { Person } from "@repo/backend/client";
import type { ProfileIndex } from "@repo/points/client";
import { describe, expect, it } from "vitest";
import { resolveProfileActor } from "../src/projections/profile.ts";
import { listedPeople } from "../src/screens/points/peopleRows.ts";

const censusOf = (people: ProfileIndex["people"]): ProfileIndex => ({
  schemaVersion: "1",
  startedAt: "2026-12-01T00:00:00.000Z",
  generatedAt: "2026-12-01T00:00:00.000Z",
  repositories: [],
  people,
});
const censusPerson = (id: string, login: string, merged: number): ProfileIndex["people"][number] => ({
  id,
  login,
  avatarUrl: "",
  repositories: [{ repository: "a/b", merged, open: 0, closed: 0 }],
});
const memberOf = (id: string, login: string): Person => ({ actor: { id, login }, welcome: 0, socialPoints: 0, x: null });

describe("listedPeople login source", () => {
  it("shows the member login when the census still holds the previous login for the same id", () => {
    const census = censusOf([censusPerson("U_1", "old-login", 3), censusPerson("U_2", "census-only", 1)]);
    const members = [memberOf("U_1", "new-login"), memberOf("U_3", "member-only")];
    const rows = listedPeople(census, members);
    expect(rows.map((row) => [row.id, row.login, row.profileLogin, row.merged])).toEqual([
      ["U_2", "census-only", "census-only", 1],
      ["U_3", "member-only", "member-only", 0],
      ["U_1", "new-login", null, 3],
    ]);
  });

  it("keeps the profile link for a case-only rename and for an unchanged login", () => {
    const census = censusOf([censusPerson("U_4", "case-login", 2), censusPerson("U_5", "same-login", 5)]);
    const members = [memberOf("U_4", "Case-Login"), memberOf("U_5", "same-login")];
    const rows = listedPeople(census, members);
    expect(rows.map((row) => [row.id, row.login, row.profileLogin, row.merged])).toEqual([
      ["U_4", "Case-Login", "Case-Login", 2],
      ["U_5", "same-login", "same-login", 5],
    ]);
  });

  it("shows plain text when a different census entry already holds the member's new login", () => {
    const census = censusOf([censusPerson("U_6", "taken-login", 1)]);
    const members = [memberOf("U_7", "taken-login")];
    const rows = listedPeople(census, members);
    expect(rows.map((row) => [row.id, row.login, row.profileLogin, row.merged])).toEqual([
      ["U_6", "taken-login", null, 1],
      ["U_7", "taken-login", null, 0],
    ]);
  });

  it("links only logins that resolve to the row's own actor", () => {
    const census = censusOf([censusPerson("U_1", "old-login", 3), censusPerson("U_2", "census-only", 1), censusPerson("U_5", "same-login", 5)]);
    const members = [memberOf("U_1", "new-login"), memberOf("U_3", "member-only"), memberOf("U_5", "same-login")];
    for (const row of listedPeople(census, members)) {
      if (row.profileLogin === null) continue;
      const resolved = resolveProfileActor({
        login: row.profileLogin,
        actors: [],
        people: census.people,
        member: row.member?.actor ?? null,
        journal: null,
      });
      expect(resolved?.id).toBe(row.id);
    }
  });
});
