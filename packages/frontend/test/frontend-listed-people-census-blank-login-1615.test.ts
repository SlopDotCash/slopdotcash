// spec/points/profiles.md, "A missing issue history is recorded as a coverage gap, never as zero"
import type { Person } from "@repo/backend/client";
import type { ProfileIndex } from "@repo/points/client";
import { describe, expect, it } from "vitest";
import { listedPeople } from "../src/screens/points/peopleRows.ts";
const census = {
  people: [
    { id: "u-blank", login: "   ", repositories: [{ merged: 3, open: 1, closed: 2 }] },
    { id: "u-padded", login: " alice ", repositories: [{ merged: 1, open: 0, closed: 0 }] },
  ],
} as unknown as ProfileIndex;
const members = [
  { actor: { id: "u-blank", login: "bob" } },
  { actor: { id: "u-padded", login: "alice" } },
  { actor: { id: "u-member", login: " carol " } },
] as unknown as ReadonlyArray<Person>;
describe("listed people census login", () => {
  it("names a member whose census login is blank", () => {
    const rows = listedPeople(census, members);
    expect(rows.find((row) => row.id === "u-blank")).toMatchObject({ login: "bob", merged: 3 });
    expect(rows.find((row) => row.id === "u-padded")).toMatchObject({ login: "alice", merged: 1 });
    expect(rows.find((row) => row.id === "u-member")).toMatchObject({ login: "carol", merged: null });
  });
  it("still lists an ordinary census login as before", () => {
    const rows = listedPeople(census, [{ actor: { id: "u-padded", login: "alice" } }] as unknown as ReadonlyArray<Person>);
    expect(rows.find((row) => row.id === "u-padded")?.login).toBe("alice");
    expect(listedPeople(undefined, members).map((row) => row.login)).toEqual(["alice", "bob", "carol"]);
  });
});
