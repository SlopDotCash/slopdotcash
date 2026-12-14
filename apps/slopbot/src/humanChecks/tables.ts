// spec/slopbot/humanChecks.md, "A request binds the requester's wallet and opens only when that wallet's exact deposit is finalized"; spec/slopbot/humanChecks.md, "The dispute resolver signs only a recorded decision, and the fee follows the finalized resolution"
export const humanCheckWrites = [
  "human_checks",
  "human_check_transitions",
  "human_check_deliveries",
  "human_check_dispute_reasons",
  "human_check_chain_events",
  "human_check_cursors",
  "human_check_readings",
  "human_check_decisions",
  "human_check_steps",
] as const;
