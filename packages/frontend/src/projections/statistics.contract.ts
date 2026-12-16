// spec/frontend/projections.md, "The merge line stays hidden until a repository is read, and a failed read shows its date"
import { vectors } from "../kernels/vectors.ts";
import { type MergeActivityRow, mergeActivityLine } from "./statistics.ts";

const row = (patch: Partial<MergeActivityRow>): MergeActivityRow => ({
  repository: "a/a",
  observedAt: "2026-12-03T00:00:00Z",
  lastAttemptFailed: false,
  lastMergedAt: null,
  waitingOutside: 0,
  waitingCapped: false,
  mergedOutsideLast30Days: 0,
  medianHoursToMerge: null,
  ...patch,
});

const merged = (lastMergedAt: string): MergeActivityRow => row({ lastMergedAt, mergedOutsideLast30Days: 1, medianHoursToMerge: 12 });

const fractional = merged("2026-12-01T00:00:00.500Z");
const whole = merged("2026-12-01T00:00:00Z");
const mergedLine = "Merging: last merge 1 day ago · no outside pull request waiting 7+ days · outside pull requests merged in a median 12 hours (30 days) · checked 3 Dec";
const nowMs = Date.parse("2026-12-03T00:00:00.250Z");

export const theMergeLineOrdersInstantsNotSpellings = vectors<readonly [ReadonlyArray<MergeActivityRow>, number], string | null>([
  [[[fractional, whole], nowMs], mergedLine],
  [[[whole, fractional], nowMs], mergedLine],
  [
    [
      [row({ observedAt: "2026-12-01T00:30:00Z" }), row({ repository: "b/b", observedAt: "2026-12-01T01:00:00+02:00" })],
      nowMs,
    ],
    "Merging: no merge found · no outside pull request waiting 7+ days · no outside pull request merged in 30 days · checked 30 Nov",
  ],
], ([rows, now]) => mergeActivityLine(rows, now));
