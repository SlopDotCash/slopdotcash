// spec/security/cases.md, "An award commits only under paid terms, eligibility and project clearance"
import { vectors } from "../../../kernels/vectors.ts";
import { decimalToMinor } from "./amount.ts";

export const typedAwardsBecomeExactMinorUnits = vectors<readonly [string, number], string | undefined>(
  [
    [["12.5", 6], "12500000"],
    [["1,000", 6], "1000000000"],
    [["1,000,000.25", 6], "1000000250000"],
    [["12,5", 6], undefined],
    [["12,34", 6], undefined],
    [[",1000", 6], undefined],
    [["1000,", 6], undefined],
    [["1.2,3", 6], undefined],
    [["12,345,678,901,234,567", 6], undefined],
    [[" 0.000001 ", 6], "1"],
    [["1", 0], "1"],
    [["9999999999999999.5", 1], "99999999999999995"],
    [["0", 6], undefined],
    [["0.0", 6], undefined],
    [["1.1234567", 6], undefined],
    [["12345678901234567", 6], undefined],
    [["00000000000000001", 6], "1000000"],
    [["000,000,000,000,000,001", 6], "1000000"],
    [["00012345678901234567", 6], undefined],
    [["00000000000000000", 6], undefined],
    [["1e6", 6], undefined],
    [["-1", 6], undefined],
    [["", 6], undefined],
    [["1", 0.5], undefined],
    [["1", -1], undefined],
    [["1", 37], undefined],
    [["1", 36], "1000000000000000000000000000000000000"],
  ],
  ([text, decimals]) => decimalToMinor(text, decimals),
);
