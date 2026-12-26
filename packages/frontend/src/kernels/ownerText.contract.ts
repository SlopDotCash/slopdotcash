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
    [["Build rooms. Price is 100 EUR. Pick a task.", undefined], "Build rooms. Pick a task."],
    [["Build rooms. Budget 5k GBP monthly. Pick a task.", undefined], "Build rooms. Pick a task."],
    [["Build rooms. Costs 10,000 JPY. Pick a task.", undefined], "Build rooms. Pick a task."],
    [["Build rooms. Price is 100 euros. Pick a task.", undefined], "Build rooms. Pick a task."],
    [["Build rooms. Costs 5000 yen. Pick a task.", undefined], "Build rooms. Pick a task."],
    [["Build rooms. Budget 5k pounds monthly. Pick a task.", undefined], "Build rooms. Pick a task."],
    [["Build rooms. Budget is EUR 100 monthly. Pick a task.", undefined], "Build rooms. Pick a task."],
    [["Build rooms. Budget GBP 5k monthly. Pick a task.", undefined], "Build rooms. Pick a task."],
    [["Build rooms. Costs JPY 10,000. Pick a task.", undefined], "Build rooms. Pick a task."],
    [["Version 2 eurydice shipped.", undefined], "Version 2 eurydice shipped."],
  ],
  ([text, symbol]) => withoutAmounts(text, symbol),
);
