// spec/points/profiles.md, "A missing issue history is recorded as a coverage gap, never as zero"
import type { Person } from "@repo/backend/client";
import type { ProfileIndex } from "@repo/points/client";
import { describe, expect, it } from "vitest";
import { listedPeople } from "../src/screens/points/peopleRows.ts";

const census = {
  people: [
    { id: "u-censused", login: "alice", repositories: [{ merged: 3, open: 1, closed: 2 }] },
    { id: "u-zero", login: "charlie", repositories: [{ merged: 0, open: 2, closed: 1 }] },
  ],
} as unknown as ProfileIndex;

const members = [
  { actor: { id: "u-censused", login: "alice" } },
  { actor: { id: "u-gap", login: "bob" } },
  { actor: { id: "u-zero", login: "charlie" } },
] as unknown as ReadonlyArray<Person>;

describe("listedPeople census coverage", () => {
  it("reports a listed member's census count and no zero for a member the loaded census omits", () => {
    const rows = listedPeople(census, members);
    const alice = rows.find((row) => row.id === "u-censused");
    const bob = rows.find((row) => row.id === "u-gap");
    const charlie = rows.find((row) => row.id === "u-zero");
    expect(alice?.merged).toBe(3);
    expect(bob?.merged).toBeNull();
    expect(charlie?.merged).toBe(0);
  });

  it("reads a census merged count that is not a whole count, or a repository named twice, as unavailable", () => {
    const broken = {
      people: [
        { id: "u-negative", login: "alice", repositories: [{ repository: "acme/widget", merged: -3, open: 0, closed: 0 }] },
        { id: "u-fractional", login: "bob", repositories: [{ repository: "acme/widget", merged: 1.5, open: 0, closed: 0 }] },
        {
          id: "u-duplicated",
          login: "carol",
          repositories: [
            { repository: "acme/widget", merged: 3, open: 0, closed: 0 },
            { repository: "acme/widget", merged: 3, open: 0, closed: 0 },
          ],
        },
        { id: "u-whole", login: "dave", repositories: [{ repository: "acme/widget", merged: 3, open: 0, closed: 0 }] },
      ],
    } as unknown as ProfileIndex;
    const rows = listedPeople(broken, undefined);
    expect(rows.map((row) => row.merged)).toEqual([null, null, null, 3]);
  });

  it("keeps every count unavailable while the census has not loaded", () => {
    const rows = listedPeople(undefined, members);
    expect(rows).toHaveLength(3);
    expect(rows.every((row) => row.merged === null)).toBe(true);
  });
});
