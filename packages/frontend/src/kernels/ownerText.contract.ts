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
    [["Build rooms. USD 2,500 a month. Pick a task.", undefined], "Build rooms. Pick a task."],
    [["Build rooms. 2,500 US dollars every month. Pick a task.", undefined], "Build rooms. Pick a task."],
    [["Build rooms. Earn 2,500$ monthly. Pick a task.", undefined], "Build rooms. Pick a task."],
    [["Build rooms. EUR 2,500 a month. Pick a task.", undefined], "Build rooms. Pick a task."],
    [["Build rooms. 2,500 euros a month. Pick a task.", undefined], "Build rooms. Pick a task."],
    [["Build rooms. ETH 2 a month. Pick a task.", "ETH"], "Build rooms. Pick a task."],
  ],
  ([text, symbol]) => withoutAmounts(text, symbol),
);
