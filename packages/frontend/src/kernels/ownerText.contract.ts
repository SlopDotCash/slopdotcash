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
    [["Build rooms. We pay USD 2,500 a month! Pick a task.", undefined], "Build rooms. Pick a task."],
    [["Build rooms. We pay 2,500$ a month. Pick a task.", undefined], "Build rooms. Pick a task."],
    [["Earn EPYH 10M. Rebuild the node.", "EPYH"], "Rebuild the node."],
    [["Pay USD5 now. Keep this.", undefined], "Keep this."],
    [["Pay 5USD now. Keep this.", undefined], "Keep this."],
    [["Pay 5 USD now. Keep this.", undefined], "Keep this."],
    [["Pay €5 now. Keep this.", undefined], "Keep this."],
    [["Pay 5€ now. Keep this.", undefined], "Pay 5€ now. Keep this."],
    [["USD 2026 roadmap. Keep this.", undefined], "USD 2026 roadmap. Keep this."],
    [["Dollars 3 ways to save. Keep this.", undefined], "Dollars 3 ways to save. Keep this."],
    [["Version 2$ is out. Keep this.", undefined], "Version 2$ is out. Keep this."],
    [["Range 3-5$ shown. Keep this.", undefined], "Range 3-5$ shown. Keep this."],
    [["EPYH 2 roadmap. Keep this.", "EPYH"], "EPYH 2 roadmap. Keep this."],
    [["Earn EPYH 500. Keep this.", "EPYH"], "Keep this."],
    [["We pay dollars 500 a month. Keep this.", undefined], "Keep this."],
    [["Version 2€ is out. Keep this.", undefined], "Version 2€ is out. Keep this."],
    [["Version 2£ is out. Keep this.", undefined], "Version 2£ is out. Keep this."],
    [["Pay 50€ now. Keep this.", undefined], "Keep this."],
    [["EPYH10M is the supply. Keep this.", "EPYH"], "EPYH10M is the supply. Keep this."],
    [["USDX 500 is a ticker. Keep this.", undefined], "USDX 500 is a ticker. Keep this."],
    [["Fix issues #40 to #45 in 3 repositories. Uses $FLYAI.", "FLYAI"], "Fix issues #40 to #45 in 3 repositories. Uses $FLYAI."],
  ],
  ([text, symbol]) => withoutAmounts(text, symbol),
);
