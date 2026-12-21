// spec/frontend/projections.md, "Monthly and lifetime standings sum the same accepted-work history"
import type { Person } from "@repo/backend/client";
import type { ProfileIndex } from "@repo/points/client";
import { describe, expect, it } from "vitest";
import { listedPeople } from "../src/screens/points/peopleRows.ts";

const census = {
  people: [{ id: " u-alice ", login: "alice", repositories: [{ merged: 3, open: 1, closed: 2 }] }],
} as unknown as ProfileIndex;

const members = [{ actor: { id: "u-alice", login: "alice" } }] as unknown as ReadonlyArray<Person>;

describe("listed people padded id", () => {
  it("lists a padded census id and its member row as one person", () => {
    const rows = listedPeople(census, members);
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ id: "u-alice", login: "alice", merged: 3 });
    expect(rows[0]?.member).toBeDefined();
  });

  it("still lists ordinary separate people", () => {
    const rows = listedPeople(undefined, [{ actor: { id: "u-bob", login: "bob" } }] as unknown as ReadonlyArray<Person>);
    expect(rows.map((row) => [row.id, row.login, row.merged])).toEqual([["u-bob", "bob", null]]);
  });
});
