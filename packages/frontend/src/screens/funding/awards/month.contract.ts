// spec/frontend/projections.md, "Award, funding and settlement status are independent facts"; spec/settlement/monthly.md, "Only a current owner, steward or repository administrator changes another recipient's amount"
import { vectors } from "../../../kernels/vectors.ts";
import { isoOf, type ParsedGross, parsedGross } from "./month.ts";

export const isoOfNeverThrowsForOutOfRangeSeconds = vectors<number, string>([
  [0, "1970-01-01T00:00:00.000Z"],
  [1_800_000_000, "2027-01-15T08:00:00.000Z"],
  [Number.NaN, "1970-01-01T00:00:00.000Z"],
  [Number.POSITIVE_INFINITY, "1970-01-01T00:00:00.000Z"],
  [1e15, "1970-01-01T00:00:00.000Z"],
], isoOf);

const baseUnitsRefusal: ParsedGross = { kind: "Refused", message: "Enter a whole number of token base units." };
const decimalRefusal: ParsedGross = { kind: "Refused", message: "Enter a positive amount using digits and a decimal point." };

export const parsedGrossValidatesZeroAmountsAgainstDecimalsAndWholeUnits = vectors<readonly [string, number | null], ParsedGross>([
  [["0", null], { kind: "Parsed", base: "0" }],
  [[" 0 ", null], { kind: "Parsed", base: "0" }],
  [["5000000", null], { kind: "Parsed", base: "5000000" }],
  [["0.0", null], baseUnitsRefusal],
  [["0.", null], baseUnitsRefusal],
  [[".0", null], baseUnitsRefusal],
  [["00", null], baseUnitsRefusal],
  [["0", 6], { kind: "Parsed", base: "0" }],
  [["0.00", 6], { kind: "Parsed", base: "0" }],
  [["0.000000", 6], { kind: "Parsed", base: "0" }],
  [["12.5", 6], { kind: "Parsed", base: "12500000" }],
  [["0.0000000", 6], { kind: "Refused", message: "This token supports at most 6 decimal places." }],
  [["0.", 6], decimalRefusal],
  [[".0", 6], decimalRefusal],
  [["00", 6], decimalRefusal],
  [["00.0", 6], decimalRefusal],
  [["0", 0], { kind: "Parsed", base: "0" }],
  [["0.0", 0], { kind: "Refused", message: "This token supports at most 0 decimal places." }],
  [["0", -1], decimalRefusal],
  [["0", 1.5], decimalRefusal],
  [["0", 37], decimalRefusal],
  [["0", Number.NaN], decimalRefusal],
], ([text, decimals]) => parsedGross(text, decimals));
