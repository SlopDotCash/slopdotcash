// spec/frontend/views.md, "A profile login resolves through membership, current actors, directory and journal in that order, and any current source vetoes a stale login"
import { describe, expect, it } from "vitest";
import { censusMatches, cycleShares, githubIdOf, shortAddress } from "../src/screens/profiles/profile.ts";

const people = [{ id: " 42 ", login: " Alice " }, { id: "43", login: "bob" }] as never;

describe("profile recording spelling", () => {
  it("matches a padded profile the same as an ordinary one", () => {
    expect(censusMatches(people, "  ALICE ", undefined)).toEqual([people[0]]);
    expect(censusMatches(people, "alice", " 42 ")).toEqual([people[0]]);
    expect(githubIdOf({ id: " 42 ", avatarUrl: "" })).toBe("42");
    expect(githubIdOf({ id: "x", avatarUrl: " https://avatars.githubusercontent.com/u/42?v=4 " })).toBe("42");
    expect(shortAddress(" 0x1234567890abcdef ")).toBe(shortAddress("0x1234567890abcdef"));
    const cycles = [{ cycleId: "2026-12", contributors: [{ actor: { id: " 42 " } }] }] as never;
    expect(cycleShares(cycles, "42")).toHaveLength(1);
  });

  it("still matches an ordinary profile as before", () => {
    expect(censusMatches(people, "bob", undefined)).toEqual([people[1]]);
    expect(censusMatches(people, "carol", undefined)).toEqual([]);
    expect(shortAddress("0x1234567890abcdef")).toBe("0x12…cdef");
  });
});
