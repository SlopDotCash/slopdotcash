// spec/points/census.md, "Every retained item has a deterministic, fail-closed selection decision with all its reasons"
import { describe, expect, it } from "vitest";
import { wireOf, wireReasons } from "../src/census/wire.ts";

type Reason = Parameters<typeof wireOf>[0];

describe("census wire reading", () => {
  it("maps a padded census reason to its wire", () => {
    expect(wireOf(" Approved " as Reason)).toBe(8);
    expect(wireOf(" Closed " as Reason)).toBe(-1);
    expect(wireOf(" Bogus " as Reason)).toBe(-1);
    expect(wireReasons([" DraftItem ", " Blocked "] as Reason[])).toEqual([6]);
  });
});
