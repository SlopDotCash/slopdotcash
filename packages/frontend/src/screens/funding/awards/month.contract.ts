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

export const monthBoundsNeverThrowsForAnUnreadableClock = vectors<number, { first: string; last: string; start: string }>([
  [Number.NaN, { first: "2026-11", last: "2026-11", start: "2026-11" }],
  [Number.POSITIVE_INFINITY, { first: "2026-11", last: "2026-11", start: "2026-11" }],
], (nowMs) => monthBounds("example", [], nowMs));
