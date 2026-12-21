// spec/frontend/projections.md, "Monthly and lifetime standings sum the same accepted-work history"
import { describe, expect, it } from "vitest";
import { listedPeople } from "../src/screens/points/peopleRows.ts";

describe("people list order", () => {
  it("orders hyphenated logins by code units", () => {
    const members = [
      { actor: { id: "1", login: "aa" } },
      { actor: { id: "2", login: "a-b" } },
    ];
    expect(listedPeople(undefined, members as never).map((person) => person.login)).toEqual(["a-b", "aa"]);
  });
  it("still orders ordinary logins alphabetically", () => {
    const members = [
      { actor: { id: "1", login: "zed" } },
      { actor: { id: "2", login: "amy" } },
    ];
    expect(listedPeople(undefined, members as never).map((person) => person.login)).toEqual(["amy", "zed"]);
  });
});
