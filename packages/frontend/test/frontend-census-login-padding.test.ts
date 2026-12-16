// spec/frontend/views.md, "A profile login resolves through membership, current actors, directory and journal in that order, and any current source vetoes a stale login"
import { describe, expect, it } from "vitest";
import { censusMatches } from "../src/screens/profiles/profile.ts";

describe("censusMatches", () => {
  it("matches a padded login and never matches a blank one", () => {
    const people = [{ id: "1", login: "alice" }, { id: "2", login: "" }] as Parameters<typeof censusMatches>[0];
    expect(censusMatches(people, " Alice ", undefined)).toHaveLength(1);
    expect(censusMatches(people, "", undefined)).toHaveLength(0);
  });
});
