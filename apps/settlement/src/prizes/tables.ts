// spec/settlement/prizeSigner.md, "Story: Sign a ready prize award list once"; spec/settlement/prizePots.md, "Story: Create a prize pot"; spec/settlement/prizePots.md, "A list is written only once the window is over and its data is complete"

export const writes = ["prize_award_lists", "prize_pots", "prize_split_runs"] as const;
