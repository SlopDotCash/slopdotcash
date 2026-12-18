// spec/frontend/projections.md, "Award, funding and settlement status are independent facts"
import { vectors } from "../../../kernels/vectors.ts";
import { isoOf, monthsBetween } from "./month.ts";

export const isoOfNeverThrowsForOutOfRangeSeconds = vectors<number, string>([
  [0, "1970-01-01T00:00:00.000Z"],
  [1_800_000_000, "2027-01-15T08:00:00.000Z"],
  [Number.NaN, "1970-01-01T00:00:00.000Z"],
  [Number.POSITIVE_INFINITY, "1970-01-01T00:00:00.000Z"],
  [1e15, "1970-01-01T00:00:00.000Z"],
], isoOf);

export const monthsBetweenRefusesAnInvalidBound = vectors<readonly [string, string], ReadonlyArray<string>>([
  [["2026-11", "2027-01"], ["2026-11", "2026-12", "2027-01"]],
  [["2026-13", "2027-01"], []],
  [["", "2026-01"], []],
  [["2026-01", "not-a-month"], []],
  [["2027-01", "2026-11"], []],
], ([first, last]) => monthsBetween(first, last));
