// spec/settlement/slopDistribution.md, "A tree pins only finalized payable wallets, provisionally in dry run and for the distributor's lifetime once live"
export const writes = ["slop_distribution_trees", "slop_distribution_pins"] as const;
