// spec/operations/notifications.md, "Only the current recipient reads or acknowledges, and only case notices ask for acknowledgment"; spec/operations/notifications.md, "The Inbox shows one delivery word and never the address, digest, provider reference or attempt count"; spec/backend/recruitingOptIn.md, "Introductions reach only opted-in open contributors through Slop Inbox with zero emails"; spec/frontend/presentation.md, "A run of rows from one sender with one subject inside a section reads as one bundle"; spec/frontend/presentation.md, "Each notice kind belongs to one of three Inbox categories"
import type { EmailDelivery, InboxNotice, NotificationKind } from "@repo/operations/client";

export interface NoticePresentation {
  readonly sender: string;
  readonly title: string;
  readonly action: string;
}

type Notice = Pick<InboxNotice, "eventKey" | "subject" | "actionPath" | "pointsDisputeReceipt">;

const disputeKey = "slopbot-points-dispute:";
const reportQueueKey = "security-queue:";

function present(sender: string, title: string, action: string): NoticePresentation {
  return { sender, title, action };
}

const project = (title: string, action = "Open project") => (n: Notice) => present(n.subject, title, action);

const restricted = (state: string) => (n: Notice) => present(n.subject, state, n.actionPath === "/admin" ? "Open admin" : "Open project");

function payoutException(n: Notice): NoticePresentation {
  if (n.eventKey.startsWith("monthly-underfunded:")) return present(n.subject, "Awards underfunded", "Open monthly awards");
  if (n.eventKey.startsWith("monthly-cut:")) return present(n.subject, "Owner cut your monthly amount", "Open month");
  return present(n.subject, "Payout held", "Open project");
}

const appeal = (dispute: string, contribution: string) => (n: Notice) =>
  n.eventKey.startsWith(disputeKey) ? present("Slopbot", dispute, "Open Points review") : present("Slopbot", contribution, "Open appeal on GitHub");

function projectRevision(n: Notice): NoticePresentation {
  if (n.eventKey.startsWith("recruiting-intro:")) return present(n.subject, "Recruiting introduction", "Manage recruiting settings");
  if (n.eventKey.startsWith(reportQueueKey)) return present(n.subject, "Reports are waiting", "Open Inbox");
  if (n.eventKey.startsWith("backlog-rule:")) return present(n.subject, n.eventKey.includes(":out:") ? "Out of rotation" : "Backlog notice", "Open settings");
  return present(n.subject, "Settings changed", "Open project");
}

const presentations: Readonly<Record<NotificationKind, (n: Notice) => NoticePresentation>> = {
  application_approved: project("Added to Slop"),
  application_rejected: project("Not added", "Add a project"),
  project_ready: project("Open for contributions"),
  project_scan_failed: project("Scan failed"),
  project_installation_lost: project("Reinstall Slopbot"),
  project_revision: projectRevision,
  award_reserved: (n) => present(n.subject, n.eventKey.startsWith("award-unclaimed:") ? "Award waiting for you" : "Award reserved", "Open payouts"),
  payment_paid: project("Payment paid", "Open payouts"),
  payout_held: project("Payout held", "Open payouts"),
  wallet_changed: (n) => present("Wallets", `${n.subject} wallet added`, "Review wallets"),
  project_quarantined: restricted("Quarantined"),
  project_banned: restricted("Banned"),
  reinstatement_requested: project("Reinstatement in review"),
  project_reinstated: project("Reinstated"),
  reinstatement_denied: project("Reinstatement denied"),
  reinstatement_review: project("Review reinstatement", "Open admin"),
  payout_exception: payoutException,
  security_case: (n) => present("Security", `Case ${n.subject.slice(-8)} updated`, "Open security cases"),
  security_report_received: (n) => present("Security", `Report ${n.subject.slice(-8)} received`, "Open security cases"),
  slopbot_appeal_review: (n) =>
    n.eventKey.startsWith(disputeKey)
      ? present("Slopbot", n.pointsDisputeReceipt ? "Points dispute filed" : "Points dispute to review", "Open Points review")
      : present("Slopbot", "Appeal to decide", "Open appeal on GitHub"),
  slopbot_appeal_resolved: appeal("Points dispute resolved", "Appeal resolved"),
  slopbot_scam_review: project("Scam closure: review author", "Open closed item on GitHub"),
  trace_licensing_available: () => present("Collect traces", "Trace licensing ended; traces are now collected", "Open Collect traces"),
  human_check_dispute_review: () => present("Human checks", "Dispute to decide", "Open human check"),
  human_check_update: () => present("Human checks", "Paid check update", "Open human check"),
};

const deliveryLabels: Readonly<Record<EmailDelivery, string>> = {
  queued: "Email: queued",
  sent: "Email: sent",
  delivered: "Email: delivered",
  failed: "Email: failed",
  uncertain: "Email: uncertain",
};

const kindKey = (kind: string): string => kind.trim().toLowerCase().replaceAll(/[\s-]+/gu, "_");

/** @throws {never} */
export function noticePresentation(notice: Pick<InboxNotice, "kind" | "eventKey" | "subject" | "actionPath" | "pointsDisputeReceipt">): NoticePresentation {
  const key = kindKey(notice.kind);
  const presentation = Object.hasOwn(presentations, key) ? presentations[key as NotificationKind] : undefined;
  return presentation === undefined ? present(notice.subject, "Update", "Open project") : presentation(notice);
}

/** @throws {never} */
export function reviewReminder(notice: Pick<InboxNotice, "kind" | "eventKey">): boolean {
  return kindKey(notice.kind) === "project_revision" && notice.eventKey.startsWith(reportQueueKey);
}

/** @throws {never} */
export function caseRevision(notice: Pick<InboxNotice, "kind" | "eventKey">): string | null {
  return kindKey(notice.kind) === "security_case" ? (/^security-case:[^:]+:(\d+)$/u.exec(notice.eventKey)?.[1] ?? null) : null;
}

export function emailDeliveryLabel(delivery: EmailDelivery): string {
  const key = kindKey(delivery);
  return Object.hasOwn(deliveryLabels, key) ? deliveryLabels[key as EmailDelivery] : `Email: ${key}`;
}
