// spec/frontend/projections.md, "Monthly and lifetime standings sum the same accepted-work history"
import type { Person } from "@repo/backend/client";
import type { ProfileIndex } from "@repo/points/client";
import { describe, expect, it } from "vitest";
import { listedPeople } from "../src/screens/points/peopleRows.ts";

const census = {
  people: [
    { id: "u-blank", login: "  ", repositories: [{ merged: 3, open: 1, closed: 2 }] },
    { id: "u-padded", login: " bob ", repositories: [{ merged: 1, open: 0, closed: 0 }] },
    { id: "u-nobody", login: "", repositories: [{ merged: 5, open: 0, closed: 0 }] },
  ],
} as unknown as ProfileIndex;

const members = [
  { actor: { id: "u-blank", login: "alice" } },
  { actor: { id: "u-member-blank", login: "   " } },
] as unknown as ReadonlyArray<Person>;

describe("listed people blank login", () => {
  it("uses the member login when the census login is blank and drops login-less rows", () => {
    const rows = listedPeople(census, members);
    expect(rows.map((row) => [row.login, row.merged])).toEqual([
      ["alice", 3],
      ["bob", 1],
    ]);
  });

  it("still lists ordinary census and member rows", () => {
    const rows = listedPeople(undefined, [{ actor: { id: "u-carol", login: "carol" } }] as unknown as ReadonlyArray<Person>);
    expect(rows.map((row) => [row.login, row.merged])).toEqual([["carol", null]]);
  });
});
