// spec/points/profiles.md, "A missing issue history is recorded as a coverage gap, never as zero"
import { describe, expect, it } from "vitest";
import { listedPeople, stewardsOf } from "../src/screens/points/peopleRows.ts";

describe("listed people", () => {
  it("does not list a blank login or an impossible merged count as a person", () => {
    const census = {
      people: [
        { id: " u-gap ", login: " ", repositories: [{ merged: Number.NaN, open: 0, closed: 0 }] },
        { id: "u-zero", login: " charlie ", repositories: [{ merged: 0, open: 2, closed: 1 }] },
      ],
    } as never;
    const members = [{ actor: { id: "u-gap", login: " bob " } }, { actor: { id: " ", login: "nobody" } }] as never;
    const rows = listedPeople(census, members);
    expect(rows.map((row) => [row.id, row.login, row.merged])).toEqual([
      ["u-gap", "bob", null],
      ["u-zero", "charlie", 0],
    ]);
  });

  it("lists each stewarded project once under its trimmed steward", () => {
    const project = { authority: { state: "verified" }, steward: { github: { nodeId: " node-1 " } }, name: " Demo " } as never;
    const blank = { authority: { state: "verified" }, steward: { github: { nodeId: " " } }, name: "Other" } as never;
    expect([...stewardsOf([project, project, blank]).entries()]).toEqual([["node-1", ["Demo"]]]);
  });
});
