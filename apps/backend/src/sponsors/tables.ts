// spec/backend/sponsorProgrammes.md, "A programme binds its sponsor, project, months, fee rate, rules digest, and signed terms"; spec/backend/sponsorProgrammes.md, "Only an out-of-rotation project unlocks a sponsor reallocation or refund intent"
export const writes = ["sponsor_programmes", "sponsor_balance_intents", "sponsor_programme_receipts"] as const;
