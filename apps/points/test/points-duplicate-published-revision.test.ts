// spec/points/seasons.md, "A season is a span of whole UTC months with a theme and the projects that opted in"
import { describe, expect, it } from "vitest";
import { parseSeasons, revisionsToRead } from "../src/kernels/seasons.ts";

const citation = 'spec/points/seasons.md, "A season is a span of whole UTC months with a theme and the projects that opted in"';
const season = parseSeasons({
  schemaVersion: "1",
  seasons: [{ id: "winter", theme: "Winter", fromMonth: "2026-12", throughMonth: "2027-02", projects: [{ projectId: "alpha", revision: 1 }] }],
})[0]!;
const row = { projectId: "alpha", revision: 1, manifestSha256: "a".repeat(64), createdAt: "2026-12-01T00:00:00.000Z" };

describe("revisionsToRead", () => {
  it(`refuses a project revision published twice (${citation})`, () => {
    expect(() => revisionsToRead(season, { schemaVersion: "1", revisions: [row, row] })).toThrow("published twice");
    expect(() => revisionsToRead(season, { schemaVersion: "1", revisions: [row, { ...row, manifestSha256: "b".repeat(64) }] })).toThrow("published twice");
  });

  it(`still reads distinct revisions (${citation})`, () => {
    const later = { ...row, revision: 2, createdAt: "2027-01-01T00:00:00.000Z" };
    expect(revisionsToRead(season, { schemaVersion: "1", revisions: [row, later] })).toEqual([row, later]);
  });
});
