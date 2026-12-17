// spec/frontend/projections.md, "Award, funding and settlement status are independent facts"
import { vectors } from "../../../kernels/vectors.ts";
import { isoOf, monthBounds } from "./month.ts";

export const isoOfNeverThrowsForOutOfRangeSeconds = vectors<number, string>([
  [0, "1970-01-01T00:00:00.000Z"],
  [1_800_000_000, "2027-01-15T08:00:00.000Z"],
  [Number.NaN, "1970-01-01T00:00:00.000Z"],
  [Number.POSITIVE_INFINITY, "1970-01-01T00:00:00.000Z"],
  [1e15, "1970-01-01T00:00:00.000Z"],
], isoOf);

export const monthBoundsNeverThrowsForOutOfRangeNow = vectors<number, ReturnType<typeof monthBounds>>(
  [
    [0, monthBounds("project", [], 0)],
    [Number.NaN, monthBounds("project", [], 0)],
    [Number.POSITIVE_INFINITY, monthBounds("project", [], 0)],
    [Number.NEGATIVE_INFINITY, monthBounds("project", [], 0)],
  ],
  (nowMs) => monthBounds("project", [], nowMs),
);
