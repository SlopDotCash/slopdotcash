// spec/settlement/payoutIdentityHold.md, "Thresholds start disabled, payer entities start unassigned, and only operators change them or record verifications"
export const writes = [
  "payout_identity_thresholds",
  "payout_identity_config_decisions",
  "payout_identity_verifications",
  "payout_identity_verification_events",
  "payout_identity_holds",
] as const;
