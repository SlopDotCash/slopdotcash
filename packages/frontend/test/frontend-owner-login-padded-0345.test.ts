// spec/frontend/projections.md, "A public ranking leaves out the owner accounts and ranks everyone else among themselves"
import { describe, expect, it } from "vitest";
import { isOwnerAccount, publicStandings } from "../src/projections/standings.ts";
describe("owner login recorded padded", () => {
  it("still leaves the public ranking", () => {
    expect(isOwnerAccount({ id: "U_owner", login: " LalaLune " })).toBe(true);
    expect(isOwnerAccount({ id: "U_owner", login: "\tShawMakesMagic\n" })).toBe(true);
    expect(isOwnerAccount({ id: "U_owner", login: "lalalune" })).toBe(true);
    expect(isOwnerAccount({ id: "U_alice", login: "alice" }, ["ada", " LalaLune "])).toBe(true);
    const rows = [
      { rank: 1, actor: { id: "U_owner", login: " LalaLune " }, points: 90 },
      { rank: 2, actor: { id: "U_alice", login: "alice" }, points: 30 },
    ];
    expect(publicStandings(rows).map((row) => [row.rank, row.actor.login, row.points])).toEqual([[1, "alice", 30]]);
  });
  it("still ranks another contributor recorded padded", () => {
    expect(isOwnerAccount({ id: "U_alice", login: " Alice " })).toBe(false);
    expect(isOwnerAccount({ id: "U_alice", login: "alice" }, ["ada", " grace "])).toBe(false);
  });
});
