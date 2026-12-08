import { vectors } from "../../kernels/vectors.ts";
import { penaltyLabel } from "./profile.ts";

export const penaltyLabelContract = vectors<string, string>(
  [
    ["spam", "Spam"],
    ["missing_evidence", "Missing PR evidence"],
    ["constructor", "constructor"],
    ["toString", "toString"],
    ["__proto__", "__proto__"],
    ["unknown_category", "unknown_category"],
  ],
  penaltyLabel,
);
