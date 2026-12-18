// spec/frontend/views.md, "Merge rate tables count opened, merged and closed pull requests per model and per client for a chosen month and hide rows below the sample minimum"
import { vectors } from "../kernels/vectors.ts";
import { outcomeMonthOf } from "./statistics.ts";

export const anOutcomeBelongsToItsUtcMonth = vectors<string | null, string | null>(
  [
    ["2026-12-03T12:00:00.000Z", "2026-12"],
    ["2027-01-01T00:30:00+09:00", "2026-12"],
    ["2026-12-31T23:30:00-02:00", "2027-01"],
    ["2026-02-30T00:00:00.000Z", null],
    ["2026-13-01T00:00:00.000Z", null],
    ["2026-12-03T12:00:00", null],
    [null, null],
  ],
  outcomeMonthOf,
);
