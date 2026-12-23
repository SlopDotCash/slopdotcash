// spec/frontend/projections.md, "Monthly and lifetime standings sum the same accepted-work history"
import { describe, expect, it } from "vitest";
import { compareActors } from "../src/projections/projectView.ts";
describe("actor login recorded padded", () => {
  it("still sorts by its login, not by the padding", () => {
    expect(compareActors({ id: "2", login: " bob " }, { id: "1", login: "alice" })).toBeGreaterThan(0);
    expect(compareActors({ id: "1", login: "alice" }, { id: "2", login: "\tbob\n" })).toBeLessThan(0);
    expect(compareActors({ id: " 1 ", login: " alice " }, { id: "1", login: "alice" })).toBe(0);
  });
  it("still falls through to the id for the same login", () => {
    expect(compareActors({ id: " 2", login: "alice" }, { id: "10", login: " alice " })).toBeGreaterThan(0);
    expect(compareActors({ id: "alice", login: "bob" }, { id: "bob", login: "alice" })).toBeGreaterThan(0);
  });
});
