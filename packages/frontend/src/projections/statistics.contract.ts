// spec/frontend/projections.md, "The merge line stays hidden until a repository is read, and a failed read shows its date"
import { vectors } from "../kernels/vectors.ts";
import { type MergeActivityRow, mergeActivityLine } from "./statistics.ts";

const row = (medianHoursToMerge: number): MergeActivityRow => ({
  repository: "slopdotcash/slop",
  observedAt: "2026-11-17T06:00:00.000Z",
  lastAttemptFailed: false,
  lastMergedAt: "2026-11-16T18:00:00.000Z",
  waitingOutside: 2,
  waitingCapped: false,
  mergedOutsideLast30Days: 9,
  medianHoursToMerge,
});

const line = (median: string): string =>
  `Merging: last merge today \u00b7 2 outside pull requests waiting 7+ days for a maintainer \u00b7 outside pull requests merged in a median ${median} (30 days) \u00b7 checked 17 Nov`;

export const medianMergeDurationsRoundAcrossTheDayBoundary = vectors<number, string | null>(
  [
    [47.4, line("47 hours")],
    [47.5, line("2 days")],
    [48, line("2 days")],
  ],
  (medianHoursToMerge) => mergeActivityLine([row(medianHoursToMerge)], Date.parse("2026-11-17T12:00:00.000Z")),
);
