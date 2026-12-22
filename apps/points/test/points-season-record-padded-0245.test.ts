// spec/points/seasons.md, "A season is a span of whole UTC months with a theme and the projects that opted in"
import { describe, expect, it } from "vitest";
import { parseSeasons, seasonNamed } from "../src/kernels/seasons.ts";

const ordinary = {
  schemaVersion: "1",
  seasons: [{ id: "season-1", theme: "Launch", fromMonth: "2026-01", throughMonth: "2026-03", projects: [{ projectId: "alpha", revision: 1 }] }],
};

describe("season recording spelling", () => {
  it("names a padded season the same as an ordinary one", () => {
    const padded = parseSeasons({
      schemaVersion: "1",
      seasons: [{ id: " Season-1 ", theme: " Launch ", fromMonth: " 2026-01 ", throughMonth: " 2026-03 ", projects: [{ projectId: " Alpha ", revision: 1 }] }],
    });
    expect(padded).toEqual(parseSeasons(ordinary));
    expect(seasonNamed(padded, " Season-1 ").id).toBe("season-1");
  });

  it("still names an ordinary season as before", () => {
    const seasons = parseSeasons(ordinary);
    expect(seasonNamed(seasons, "season-1").id).toBe("season-1");
    expect(() => seasonNamed(seasons, "season-2")).toThrow(RangeError);
  });
});
