// spec/frontend/feePages.md, "A pay page offers a way to pay only from a record that equals the published terms"
import { standingDepositItem } from "./standingDepositItem.ts";
import { vectors } from "./vectors.ts";

export const malformedStandingDepositInputsHashToNothing = vectors<readonly [string, number], string>([
  [["", 1], ""],
  [["0x10", 1], ""],
  [[" 42", 1], ""],
  [["18446744073709551616", 1], ""],
  [["42", -1], ""],
  [["42", 1.5], ""],
  [["0", 1], ""],
  [["42", 0], ""],
], ([githubId, round]) => standingDepositItem(githubId, round));
