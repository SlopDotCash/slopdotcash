import { describe, expect, it } from "vitest";
import { listedPeople } from "../src/screens/points/peopleRows.ts";
describe("people login id order", () => {
  it("people with one login list in id order", () => {
    const members = [
      { actor: { id: "2", login: "alice" } },
      { actor: { id: "1", login: "alice" } },
      { actor: { id: "3", login: "bob" } },
    ] as never;
    expect(listedPeople(undefined, members).map((person) => person.id)).toEqual(["1", "2", "3"]);
  });
});
