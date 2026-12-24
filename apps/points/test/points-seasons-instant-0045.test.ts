// spec/points/seasons.md, "A season is a span of whole UTC months with a theme and the projects that opted in"
import { describe, expect, test } from "vitest";
import { seasonOutcomes } from "../src/kernels/seasons.ts";

const snapshot = (outcomeAt: string) => ({
  generatedAt: "2027-01-02T00:00:00.000Z",
  window: { from: "2026-12-01T00:00:00.000Z", to: "2027-01-02T00:00:00.000Z" },
  repositories: [{ id: "repo-1", projectId: "alpha" }],
  pullRequestOutcomes: [
    { id: "pull-1", repository: "repo-1", state: "merged", openedAt: "2026-12-20T00:00:00.000Z", outcomeAt, models: [], clients: [] },
  ],
});
const keys = { model: (identifier: string) => identifier, client: (value: string) => value };

describe("season outcome instants", () => {
  test("refuses an outcome instant dated on a day that does not exist (spec/points/seasons.md, \"A season is a span of whole UTC months\")", () => {
    expect(() => seasonOutcomes(snapshot("2027-02-30T00:00:00.000Z"), keys)).toThrow(RangeError);
    expect(() => seasonOutcomes(snapshot("2026-04-31T00:00:00+02:00"), keys)).toThrow(RangeError);
    expect(() => seasonOutcomes(snapshot("2026-12-31T23:59:60.000Z"), keys)).toThrow(RangeError);
  });

  test("still buckets real instants, leap days and offsets by UTC month", () => {
    expect(seasonOutcomes(snapshot("2028-02-29T12:00:00.000Z"), keys).pulls?.[0]?.month).toBe(202802);
    expect(seasonOutcomes(snapshot("2027-01-01T00:30:00+02:00"), keys).pulls?.[0]?.month).toBe(202612);
  });
});
