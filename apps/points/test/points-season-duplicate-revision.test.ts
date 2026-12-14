// spec/points/seasons.md, "A season is a span of whole UTC months with a theme and the projects that opted in"
import { describe, expect, it } from "vitest";
import { parseSeasons, revisionsToRead } from "../src/kernels/seasons.ts";

const season = parseSeasons({
  schemaVersion: "1",
  seasons: [{ id: "winter", theme: "Winter", fromMonth: "2026-12", throughMonth: "2026-12", projects: [{ projectId: "alpha", revision: 2 }] }],
})[0]!;
const row = { projectId: "alpha", revision: 2, manifestSha256: "a".repeat(64), createdAt: "2026-12-01T00:00:00.000Z" };

describe("season revision list", () => {
  it("refuses a revision list that names one project revision twice", () => {
    expect(() => revisionsToRead(season, { schemaVersion: "1", revisions: [row, row] })).toThrow("more than once");
    expect(() => revisionsToRead(season, { schemaVersion: "1", revisions: [row, { ...row, manifestSha256: "b".repeat(64) }] })).toThrow("more than once");
  });

  it("still reads distinct revisions of the named project once each", () => {
    const later = { ...row, revision: 3, createdAt: "2026-12-02T00:00:00.000Z" };
    expect(revisionsToRead(season, { schemaVersion: "1", revisions: [row, later] })).toEqual([row, later]);
  });
});
