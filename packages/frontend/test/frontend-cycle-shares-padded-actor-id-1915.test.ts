import { describe, expect, it } from "vitest";
import { cycleShares } from "../src/screens/profiles/profile.ts";

const cycles = [{ cycleId: "2026-12", contributors: [{ actor: { id: "123" } }] }] as never;

describe("cycleShares with a padded actor id", () => {
  it("finds the contributor's share when the actor id is padded", () => {
    const shares = cycleShares(cycles, " 123 ");
    expect(shares).toHaveLength(1);
    expect(shares[0]?.cycle.cycleId).toBe("2026-12");
  });

  it("still finds the share for the ordinary exact id and none for another actor", () => {
    expect(cycleShares(cycles, "123")).toHaveLength(1);
    expect(cycleShares(cycles, "456")).toHaveLength(0);
  });
});
