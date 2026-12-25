//@ backend dafny
// spec/operations/notifications.md, "A replay of the same source change and recipient adds nothing"
import type { Kind } from "../../gen/operations__notifications.ts";

//@ pure
export function isStoredKind(stored: string): boolean {
  const recorded = typeof stored === "string" ? stored.trim().toLowerCase().replaceAll("-", "_") : stored;
  return recorded === "application_approved" || recorded === "application_rejected" || recorded === "project_revision"
    || recorded === "award_reserved" || recorded === "payment_paid" || recorded === "payout_held" || recorded === "wallet_changed"
    || recorded === "project_quarantined" || recorded === "project_banned" || recorded === "reinstatement_requested"
    || recorded === "project_reinstated" || recorded === "reinstatement_denied" || recorded === "reinstatement_review"
    || recorded === "payout_exception" || recorded === "security_case" || recorded === "project_ready"
    || recorded === "project_scan_failed" || recorded === "project_installation_lost" || recorded === "security_report_received"
    || recorded === "slopbot_appeal_review" || recorded === "slopbot_scam_review" || recorded === "trace_licensing_available"
    || recorded === "human_check_dispute_review" || recorded === "human_check_update";
}

//@ pure
export function storedKind(kind: Kind): string {
  //@ ensures isStoredKind(\result)
  if (kind === "ApplicationApproved") return "application_approved";
  if (kind === "ApplicationRejected") return "application_rejected";
  if (kind === "ProjectRevision") return "project_revision";
  if (kind === "AwardReserved") return "award_reserved";
  if (kind === "PaymentPaid") return "payment_paid";
  if (kind === "PayoutHeld") return "payout_held";
  if (kind === "WalletChanged") return "wallet_changed";
  if (kind === "ProjectQuarantined") return "project_quarantined";
  if (kind === "ProjectBanned") return "project_banned";
  if (kind === "ReinstatementRequested") return "reinstatement_requested";
  if (kind === "ProjectReinstated") return "project_reinstated";
  if (kind === "ReinstatementDenied") return "reinstatement_denied";
  if (kind === "ReinstatementReview") return "reinstatement_review";
  if (kind === "PayoutException") return "payout_exception";
  if (kind === "SecurityCase") return "security_case";
  if (kind === "ProjectReady") return "project_ready";
  if (kind === "ProjectScanFailed") return "project_scan_failed";
  if (kind === "ProjectInstallationLost") return "project_installation_lost";
  if (kind === "SecurityReportReceived") return "security_report_received";
  if (kind === "SlopbotAppealReview") return "slopbot_appeal_review";
  if (kind === "SlopbotScamReview") return "slopbot_scam_review";
  if (kind === "HumanCheckDisputeReview") return "human_check_dispute_review";
  if (kind === "HumanCheckUpdate") return "human_check_update";
  return "trace_licensing_available";
}

//@ pure
export function kindOfStored(stored: string): Kind {
  const recorded = typeof stored === "string" ? stored.trim().toLowerCase().replaceAll("-", "_") : stored;
  //@ requires isStoredKind(stored)
  //@ ensures storedKind(\result) === stored
  if (recorded === "application_approved") return "ApplicationApproved";
  if (recorded === "application_rejected") return "ApplicationRejected";
  if (recorded === "project_revision") return "ProjectRevision";
  if (recorded === "award_reserved") return "AwardReserved";
  if (recorded === "payment_paid") return "PaymentPaid";
  if (recorded === "payout_held") return "PayoutHeld";
  if (recorded === "wallet_changed") return "WalletChanged";
  if (recorded === "project_quarantined") return "ProjectQuarantined";
  if (recorded === "project_banned") return "ProjectBanned";
  if (recorded === "reinstatement_requested") return "ReinstatementRequested";
  if (recorded === "project_reinstated") return "ProjectReinstated";
  if (recorded === "reinstatement_denied") return "ReinstatementDenied";
  if (recorded === "reinstatement_review") return "ReinstatementReview";
  if (recorded === "payout_exception") return "PayoutException";
  if (recorded === "security_case") return "SecurityCase";
  if (recorded === "project_ready") return "ProjectReady";
  if (recorded === "project_scan_failed") return "ProjectScanFailed";
  if (recorded === "project_installation_lost") return "ProjectInstallationLost";
  if (recorded === "security_report_received") return "SecurityReportReceived";
  if (recorded === "slopbot_appeal_review") return "SlopbotAppealReview";
  if (recorded === "slopbot_scam_review") return "SlopbotScamReview";
  if (recorded === "human_check_dispute_review") return "HumanCheckDisputeReview";
  if (recorded === "human_check_update") return "HumanCheckUpdate";
  return "TraceLicensingAvailable";
}
