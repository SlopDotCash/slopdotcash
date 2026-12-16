// spec/slopbot/humanChecks.md, "A request fixes its kind, its written steps or question, and the named environment of a device test"; spec/slopbot/humanChecks.md, "A claim waits 24 hours for the requester to assign the claimer's wallet on chain, and the record follows only the chain"; spec/slopbot/humanChecks.md, "The fee follows only finalized contract events: revoke and expiry refund it whole, release and collection pay the split"
import { formatBaseUnits } from "@repo/settlement/kernels/amounts";

export const checkKinds = [
  ["ChangeReview", "Change review"],
  ["ManualQa", "Manual QA"],
  ["DeviceTest", "Device test"],
  ["AccessibilityCheck", "Accessibility check"],
  ["UsabilityWalkthrough", "Usability walkthrough"],
] as const;

export const verdicts = [
  ["ReadyToSubmit", "Ready to submit"],
  ["NeedsChanges", "Needs changes"],
  ["DoNotSubmit", "Do not submit"],
] as const;

const phaseLabels: Readonly<Record<string, string>> = {
  Requested: "Waiting for your deposit",
  Open: "Open",
  Claimed: "Claimed, waiting for assignment",
  Assigned: "Assigned",
  Delivered: "Delivered",
  Disputed: "Disputed",
  Released: "Paid",
  Refunded: "Refunded",
  Cancelled: "Revoked and refunded",
};

const deadlineLabels: Readonly<Record<string, string>> = {
  Open: "Offer ends",
  Claimed: "Assignment due by",
  Assigned: "Delivery due by",
  Delivered: "Dispute window ends",
};

const noticeTexts: Readonly<Record<string, string>> = {
  DepositNotAdmitted: "A deposit that does not match this request was recorded. It did not open the request.",
  AssignmentNotMatched: "The wallet assigned on chain is not the claimer's wallet.",
  DeliveryNotMatched: "The delivery on chain does not match the checker's report.",
  ResolutionNotAsDecided: "The resolution on chain differs from the recorded decision. The moderators were told.",
  ClaimAwaitingAssignment: "A member claimed this check. Assign their wallet on chain before the assignment window ends.",
  CheckAssigned: "The checker's wallet is assigned on chain. Their delivery window has started.",
  DeliveryLanded: "The delivery is final on chain. The 72-hour dispute window has started.",
  DisputeOpened: "The requester disputed this check.",
  DisputeEscalated: "A moderator decides this dispute.",
  DisputeDecided: "This dispute is decided.",
  PayoutCredited: "The token refused a payout, so the contract credited it. The payee withdraws it from the wallet it was owed to.",
};

const timeFormat = new Intl.DateTimeFormat("en-US", { day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit", hourCycle: "h23", timeZone: "UTC" });

/** @throws {never} */
export function kindLabel(kind: string): string {
  return checkKinds.find(([id]) => id === kind)?.[1] ?? kind;
}

/** @throws {never} */
export function verdictLabel(verdict: string): string {
  return verdicts.find(([id]) => id === verdict)?.[1] ?? verdict;
}

/** @throws {never} */
export function phaseLabel(phase: string): string {
  return phaseLabels[phase] ?? phase;
}

/** @throws {never} */
export function deadlineLabel(phase: string): string | undefined {
  return deadlineLabels[phase];
}

/** @throws {never} */
export function noticeText(notice: string): string | undefined {
  return noticeTexts[notice];
}

/** @throws {never} */
export function usdc(minor: string): string {
  return /^[0-9]{1,30}$/u.test(minor) ? `${formatBaseUnits({ value: BigInt(minor), decimals: 6 })} USDC` : minor;
}

/** @throws {never} */
export function sharePercent(shareBps: number): string {
  return `${(shareBps / 100).toLocaleString("en-US", { maximumFractionDigits: 2 })}%`;
}

const isoInstant = /^(\d{4})-(\d{2})-(\d{2})(?:T(\d{2}):(\d{2})(?::(\d{2})(?:\.\d+)?)?(Z|[+-]\d{2}:\d{2}))?$/u;

/** @throws {never} */
function storedInstant(value: string): Date | undefined {
  const match = isoInstant.exec(value);
  if (match === null) return undefined;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const leap = year % 4 === 0 && (year % 100 !== 0 || year % 400 === 0);
  const daysInMonth = [31, leap ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31][month - 1];
  if (daysInMonth === undefined || day < 1 || day > daysInMonth) return undefined;
  if (match[4] !== undefined && (Number(match[4]) > 23 || Number(match[5]) > 59 || Number(match[6] ?? 0) > 59)) return undefined;
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? undefined : date;
}

/** @throws {never} */
export function utcTime(iso: string): string {
  const at = storedInstant(iso);
  return at === undefined ? iso : `${timeFormat.format(at)} UTC`;
}
