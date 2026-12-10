// spec/frontend/projections.md, "Award, funding and settlement status are independent facts"
import { vectors } from "../../kernels/vectors.ts";
import { contributorStateLabel, cycleStateLabel, percentText } from "./labels.ts";
export const sharePercentagesRoundHalfwayValuesUp = vectors<number | bigint, string>([
  [0, "0.00%"], [49, "0.00%"], [50, "0.01%"], [149, "0.01%"], [150, "0.02%"], [250, "0.03%"], [1050, "0.11%"], [2850, "0.29%"], [10050, "1.01%"], [123450, "12.35%"], [999950, "100.00%"], [1000000, "100.00%"], [150n, "0.02%"],
], percentText);

export const cycleLabelsFallBackToTheStateItself = vectors<readonly [string, string], string>(
  [
    [["cycle", "paid"], "Paid"],
    [["cycle", "toString"], "toString"],
    [["cycle", "constructor"], "constructor"],
    [["cycle", "live"], "live"],
    [["contributor", "held-below-minimum"], "Held · below min"],
    [["contributor", "__proto__"], "__proto__"],
    [["contributor", "pending"], "pending"],
  ],
  ([kind, state]) => (kind === "cycle" ? cycleStateLabel(state) : contributorStateLabel(state)),
);
