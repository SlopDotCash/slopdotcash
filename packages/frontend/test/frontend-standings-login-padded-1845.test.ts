// spec/frontend/projections.md, "A public ranking leaves out the owner accounts and ranks everyone else among themselves"
import { describe, expect, it } from "vitest";
import { loginKey, standingsFor } from "../src/projections/standings.ts";

describe("standing login recording spelling", () => {
  it("keys a padded login the same as an ordinary one", () => {
    expect(loginKey(" Alice ")).toBe(loginKey("alice"));
    expect(loginKey("alice")).toBe("alice");
    expect(loginKey(" ALICE ")).toBe("alice");
    expect(loginKey(" bob ")).not.toBe(loginKey("alice"));
  });

  it("still ranks ordinary standing entries by points", () => {
    const rows = standingsFor(
      [
        { actor: 1, period: 0, points: 3 },
        { actor: 2, period: 0, points: 5 },
      ] as never,
      0,
    );
    expect(rows.map((row) => row.actor)).toEqual([2, 1]);
  });
});
