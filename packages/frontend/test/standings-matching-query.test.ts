// spec/frontend/projections.md, "Monthly and lifetime standings sum the same accepted-work history"
import { describe, expect, it } from "vitest";
import { matching } from "../src/screens/points/standings.ts";

const rows = [{ login: "alice" }, { login: "bob" }];
const logins = (query: string) => matching(rows, query, (row) => row.login).map((row) => row.login);

describe("standings search matching", () => {
  it("ignores surrounding whitespace in the query, as the people search already does", () => {
    expect(logins("alice")).toEqual(["alice"]);
    expect(logins(" alice ")).toEqual(["alice"]);
    expect(logins("  ALI")).toEqual(["alice"]);
  });

  it("a whitespace-only query matches everyone, like an empty query", () => {
    expect(logins("")).toEqual(["alice", "bob"]);
    expect(logins("   ")).toEqual(["alice", "bob"]);
  });
});
