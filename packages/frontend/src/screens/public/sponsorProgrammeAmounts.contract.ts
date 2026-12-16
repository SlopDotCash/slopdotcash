// spec/backend/sponsorProgrammes.md, "A programme binds its sponsor, project, months, fee rate, rules digest, and signed terms"
import { vectors } from "../../kernels/vectors.ts";
import { parseStableDisplayToMinor } from "./sponsorProgrammeAmounts.ts";

export const sponsorAmountsBecomeExactMinorUnits = vectors<string, string | undefined>(
  [
    ["12.5", "12500000"],
    ["1,000", "1000000000"],
    ["1,000,000.25", "1000000250000"],
    [" 0.000001 ", "1"],
    ["12,5", undefined],
    ["12,34", undefined],
    [",1000", undefined],
    ["1000,", undefined],
    ["1.2,3", undefined],
    ["1,00", undefined],
    ["0", undefined],
    ["0.0", undefined],
    ["1.1000000", "1100000"],
    ["0.1000000", "100000"],
    ["1.0000001", undefined],
  ],
  parseStableDisplayToMinor,
);
