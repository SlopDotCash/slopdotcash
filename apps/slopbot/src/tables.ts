// spec/slopbot/eventLog.md, "A verified delivery for a public repository is recorded once, whatever its registration, and a failed record never changes the webhook's answer"; spec/slopbot/submissionFeeGate.md, "One job asks under a lease, and a failed write hands the lease back"; spec/slopbot/reviewCap.md, "A review admits its item before any call, and a full month refuses only a new item"
import { appealWrites } from "./appeals/tables.ts";
import { budgetWrites } from "./budget/tables.ts";
import { cardWrites } from "./cards/tables.ts";
import { closeAttemptWrites } from "./closeAttempt/tables.ts";
import { eventLogWrites } from "./events/tables.ts";
import { feeWrites } from "./fee/tables.ts";
import { holdWrites } from "./holds/tables.ts";
import { humanCheckWrites } from "./humanChecks/tables.ts";
import { ingressWrites } from "./ingress/tables.ts";
import { installationWrites } from "./installation/tables.ts";
import { dlqWrites } from "./jobs/tables.ts";
import { leaseWrites } from "./lease/tables.ts";
import { marketplaceWrites } from "./marketplace/tables.ts";
import { publishWrites } from "./publish/tables.ts";
import { readinessWrites } from "./readiness/tables.ts";
import { readyWrites } from "./ready/tables.ts";
import { reviewCapWrites } from "./review/tables.ts";
import { routeWrites } from "./route/tables.ts";
import { spendWrites } from "./spend/tables.ts";
import { historyWrites } from "./value/history/tables.ts";
import { inferenceWrites } from "./value/inference/tables.ts";
import { requestWrites } from "./value/requests/tables.ts";
import { workUnitWrites } from "./value/workUnits/tables.ts";

export const writes = [
  ...ingressWrites,
  ...eventLogWrites,
  ...installationWrites,
  ...dlqWrites,
  ...marketplaceWrites,
  ...cardWrites,
  ...leaseWrites,
  ...routeWrites,
  ...spendWrites,
  ...budgetWrites,
  ...readinessWrites,
  ...publishWrites,
  ...closeAttemptWrites,
  ...holdWrites,
  ...appealWrites,
  ...requestWrites,
  ...inferenceWrites,
  ...historyWrites,
  ...workUnitWrites,
  ...reviewCapWrites,
  ...readyWrites,
  ...feeWrites,
  ...humanCheckWrites,
] as const;
