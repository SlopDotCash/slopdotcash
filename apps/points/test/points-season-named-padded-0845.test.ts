// spec/points/seasons.md, "A season is a span of whole UTC months with a theme and the projects that opted in"
import { describe, expect, it } from "vitest";
import { parseSeasons, seasonNamed } from "../src/kernels/seasons.ts";

describe("season lookup", () => {
  it("reads a padded season name and padded months as their values", () => {
    const seasons = parseSeasons({
      schemaVersion: "1",
      seasons: [{ id: "winter", theme: "Winter", fromMonth: " 2026-12 ", throughMonth: " 2027-02 ", projects: [{ projectId: "alpha", revision: 1 }] }],
    });
    expect(seasonNamed(seasons, " winter ").id).toBe("winter");
    expect(() => seasonNamed(seasons, " spring ")).toThrow(RangeError);
  });
});
