// spec/frontend/feePages.md, "A pay page offers a way to pay only from a record that equals the published terms"
import { formatSlopAmount, formatTokenUnits, standingDepositItem } from "./standingDepositItem.ts";
import { vectors } from "./vectors.ts";

export const malformedStandingDepositInputsHashToNothing = vectors<readonly [string, number], string>([
  [["", 1], ""],
  [["0x10", 1], ""],
  [[" 42", 1], ""],
  [["18446744073709551616", 1], ""],
  [["42", -1], ""],
  [["42", 1.5], ""],
  [["0", 1], ""],
  [["042", 1], ""],
  [["00042", 1], ""],
  [["42", 0], ""],
], ([githubId, round]) => standingDepositItem(githubId, round));

export const onlyACanonicalRecordedAmountIsFormattedAsAnAmount = vectors<readonly [string, number], string>([
  [["0", 18], "0"], [["5", 18], "0.000000000000000005"], [["1500000000000000000", 18], "1.5"], [["1500000", 6], "1.5"],
  [["", 18], ""], [[" ", 18], " "], [["0x10", 18], "0x10"], [["+5", 18], "+5"], [[" 5 ", 18], " 5 "], [["05", 18], "05"], [["-5", 18], "-5"], [["5.0", 18], "5.0"],
], ([amount, decimals]) => formatTokenUnits(amount, decimals));

export const aNonCanonicalSlopAmountKeepsItsRecordedText = vectors<string, string>([
  ["0", "0 SLOP"], ["1500000000000000000", "1.5 SLOP"], ["", " SLOP"], ["0x10", "0x10 SLOP"],
], (amount) => formatSlopAmount(amount));
