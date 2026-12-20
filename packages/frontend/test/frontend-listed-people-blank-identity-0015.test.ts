// spec/backend/accounts.md, "Public reads show only public open members and never publish anything"
import { describe, expect, it } from "vitest";
import { listedPeople } from "../src/screens/points/peopleRows.ts";

describe("listedPeople blank and padded identities", () => {
  it("keeps one named row per real id and no blank-id row", () => {
    const members = [
      { actor: { id: " 1 ", login: " bob " } },
      { actor: { id: "", login: "ghost" } },
      { actor: { id: "2", login: "  " } },
      { actor: { id: "1", login: "bob" } },
    ] as never;
    const people = listedPeople(undefined, members);
    expect(people.map((person) => [person.id, person.login])).toEqual([
      ["1", "bob"],
      ["2", "unknown"],
    ]);
  });
});
