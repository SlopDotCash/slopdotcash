// spec/frontend/projections.md, "A month that is not Funded says it is unfunded, and an owner's own text adds no amount"
import { withoutAmounts } from "./ownerText.ts";
import { vectors } from "./vectors.ts";

export const anUnfundedProjectsOwnTextLosesEachSentenceThatStatesAnAmount = vectors<readonly [string, string | undefined], string>(
  [
    [["Build rooms for agents.\n\nPick a task.", undefined], "Build rooms for agents.\n\nPick a task."],
    [["Build rooms. We pay $2,500.50 a month! Pick a task.", undefined], "Build rooms. Pick a task."],
    [["Build rooms. 2.5k USDG every month. Pick a task.", undefined], "Build rooms. Pick a task."],
    [["Share 500 dollars", undefined], ""],
    [["Earn 10M EPYH. Rebuild the node.", "EPYH"], "Rebuild the node."],
    [["Earn 530k $FLYAI. Grow the brain.", "FLYAI"], "Grow the brain."],
    [["Fix issues #40 to #45 in 3 repositories. Uses $FLYAI.", "FLYAI"], "Fix issues #40 to #45 in 3 repositories. Uses $FLYAI."],
    [["We raised USD 100. Pick a task.", undefined], "Pick a task."],
    [["Budget is USDC 5,000 monthly. Pick a task.", undefined], "Pick a task."],
    [["It costs 100$. Pick a task.", undefined], "Pick a task."],
    [["Price is 100 euros. Pick a task.", undefined], "Pick a task."],
    [["Earn EPYH 10M. Rebuild the node.", "EPYH"], "Rebuild the node."],
    [["Earn EUR 50. Pick a task.", undefined], "Pick a task."],
    [["Price is 10,000 yen. Pick a task.", undefined], "Pick a task."],
  ],
  ([text, symbol]) => withoutAmounts(text, symbol),
);
