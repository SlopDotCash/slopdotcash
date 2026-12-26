// spec/frontend/projections.md, "A public deposit asks the wallet only while the project stands as it was reviewed"
import { type Period, shiftPeriod } from "@repo/settlement/kernels/calendar";
import { depositStanding, type DepositStanding } from "../../../../gen/frontend__projections.ts";
import { deploymentsOf, type FundingDeployment, type FundingProject, monthlyCapAt, sameVault } from "./project.schema.ts";

export interface ProjectNow {
  readonly active: boolean;
  readonly project: FundingProject;
}

const monthsCompared = [0, 1, 2, 3];

/** @throws {never} */
function vaultKept(now: FundingProject, { network, vault, asset, owner }: FundingDeployment): boolean {
  return deploymentsOf(now).some((candidate) => candidate.network === network && sameVault(network, candidate.vault, vault) && sameVault(network, candidate.asset, asset) && sameVault(network, candidate.owner, owner));
}

/** @throws {RangeError} */
export function standingOf(reviewed: FundingProject, deployment: FundingDeployment, period: Period, now: ProjectNow): DepositStanding {
  const amountKept = now.project.reward.kind === reviewed.reward.kind && monthsCompared.every((ahead) => monthlyCapAt(now.project, shiftPeriod(period, ahead)) === monthlyCapAt(reviewed, shiftPeriod(period, ahead)));
  return depositStanding(now.active ? "ProjectLive" : "ProjectShut", vaultKept(now.project, deployment), amountKept);
}

/** @throws {never} */
export function movedText(standing: DepositStanding): string {
  switch (standing) {
    case "ProjectClosed": return "This project was paused or closed, so it takes no deposits now. No new deposit was sent.";
    case "VaultReplaced": return "This project's vault was replaced. No new deposit was sent. Check the new vault before you deposit.";
    case "AmountChanged": return "This project's monthly amount changed. No new deposit was sent. Check the amount again before you deposit.";
    case "ProjectNotRead": return "The project could not be read, so nothing was sent. Try again.";
    case "StandsAsReviewed": return "";
  }
}
