// spec/frontend/projections.md, "Monthly and lifetime standings sum the same accepted-work history"
import type { Person } from "@repo/backend/client";
import { describe, expect, it } from "vitest";
import { listedPeople } from "../src/screens/points/peopleRows.ts";

const members = [
  { actor: { id: "u-alice", login: "alice" } },
  { actor: { id: "u-zoe", login: "Zoe" } },
  { actor: { id: "u-ab", login: "ab" } },
  { actor: { id: "u-a-b", login: "a-b" } },
] as unknown as ReadonlyArray<Person>;

describe("listedPeople order", () => {
  it("orders logins by code units, not the runtime collation", () => {
    expect(listedPeople(undefined, members).map((row) => row.login)).toEqual(["Zoe", "a-b", "ab", "alice"]);
  });
});
