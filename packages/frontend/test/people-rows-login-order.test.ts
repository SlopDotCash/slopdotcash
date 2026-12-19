// spec/backend/accounts.md, "Public reads show only public open members and never publish anything"
import { describe, expect, it } from "vitest";
import { listedPeople } from "../src/screens/points/peopleRows.ts";

describe("listedPeople order", () => {
  it("orders logins by code units, not the runtime collation", () => {
    const members = ["alice", "Bob", "carol", "Dave", "_erin", "-frank", "Zoe"].map((login, index) => ({
      actor: { id: String(index), login },
    })) as never;
    expect(listedPeople(undefined, members).map((person) => person.login)).toEqual([
      "-frank",
      "Bob",
      "Dave",
      "Zoe",
      "_erin",
      "alice",
      "carol",
    ]);
  });
});
