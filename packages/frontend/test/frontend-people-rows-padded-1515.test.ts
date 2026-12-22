// spec/backend/accounts.md, "Public reads show only public open members and never publish anything"
import { describe, expect, it } from "vitest";
import { listedPeople, stewardsOf } from "../src/screens/points/peopleRows.ts";

const project = (state: string, nodeId: string, name: string) =>
  ({ authority: { state }, steward: { github: { nodeId } }, name }) as never;
const census = (id: string, login: string) =>
  ({ people: [{ id, login, repositories: [{ merged: 2, open: 0, closed: 0 }] }] }) as never;

describe("people rows recording spelling", () => {
  it("lists a padded verified steward under that steward", () => {
    expect(stewardsOf([project(" Verified ", " node-1 ", " Alpha "), project("verified", "node-1", "Beta")]))
      .toEqual(new Map([["node-1", ["Alpha", "Beta"]]]));
    expect(stewardsOf([project("denied", "node-1", "Alpha")]).size).toBe(0);
    expect(stewardsOf([project("verified", "   ", "Alpha")]).size).toBe(0);
  });

  it("matches a padded member to their census row once", () => {
    const members = [{ actor: { id: " 1 ", login: " Alice " } }] as never;
    const listed = listedPeople(census("1", " Alice "), members);
    expect(listed).toHaveLength(1);
    expect(listed[0]).toMatchObject({ id: "1", login: "Alice", merged: 2 });
    expect(listedPeople(census(" 1 ", "Alice"), [] as never)[0]).toMatchObject({ id: "1", login: "Alice", merged: 2 });
  });
});
