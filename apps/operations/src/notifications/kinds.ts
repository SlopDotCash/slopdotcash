//@ backend dafny
// spec/operations/notifications.md, "A replay of the same source change and recipient adds nothing"
import type { Kind } from "../../gen/operations__notifications.ts";

//@ pure
export function isStoredKind(stored: string): boolean {
  const value = stored.trim();
  return value === "application_approved" || value === "application_rejected" || value === "project_revision"
    || value === "award_reserved" || value === "payment_paid" || value === "payout_held" || value === "wallet_changed"
    || value === "project_quarantined" || value === "project_banned" || value === "reinstatement_requested"
    || value === "project_reinstated" || value === "reinstatement_denied" || value === "reinstatement_review"
    || value === "payout_exception" || value === "security_case" || value === "project_ready"
    || value === "project_scan_failed" || value === "project_installation_lost" || value === "security_report_received"
    || value === "slopbot_appeal_review" || value === "slopbot_scam_review" || value === "trace_licensing_available"
    || value === "human_check_dispute_review" || value === "human_check_update";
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
  const value = stored.trim();
  if (value === "application_approved") return "ApplicationApproved";
  if (value === "application_rejected") return "ApplicationRejected";
  if (value === "project_revision") return "ProjectRevision";
  if (value === "award_reserved") return "AwardReserved";
  if (value === "payment_paid") return "PaymentPaid";
  if (value === "payout_held") return "PayoutHeld";
  if (value === "wallet_changed") return "WalletChanged";
  if (value === "project_quarantined") return "ProjectQuarantined";
  if (value === "project_banned") return "ProjectBanned";
  if (value === "reinstatement_requested") return "ReinstatementRequested";
  if (value === "project_reinstated") return "ProjectReinstated";
  if (value === "reinstatement_denied") return "ReinstatementDenied";
  if (value === "reinstatement_review") return "ReinstatementReview";
  if (value === "payout_exception") return "PayoutException";
  if (value === "security_case") return "SecurityCase";
  if (value === "project_ready") return "ProjectReady";
  if (value === "project_scan_failed") return "ProjectScanFailed";
  if (value === "project_installation_lost") return "ProjectInstallationLost";
  if (value === "security_report_received") return "SecurityReportReceived";
  if (value === "slopbot_appeal_review") return "SlopbotAppealReview";
  if (value === "slopbot_scam_review") return "SlopbotScamReview";
  if (value === "human_check_dispute_review") return "HumanCheckDisputeReview";
  if (value === "human_check_update") return "HumanCheckUpdate";
  return "TraceLicensingAvailable";
}
