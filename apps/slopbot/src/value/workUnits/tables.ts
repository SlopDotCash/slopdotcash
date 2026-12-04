// spec/slopbot/workUnits.md, "One transaction checks predecessors, legacy records, sources, claims and the publication fence"; spec/slopbot/valueEvidence.md, "A complete census is shared for an hour after the source it serves was accepted"

export const workUnitWrites = ["slopbot_work_unit_journal", "slopbot_work_unit_sources", "slopbot_work_unit_claims", "slopbot_work_unit_predecessors", "slopbot_work_unit_source_numbers", "slopbot_value_census"] as const;
