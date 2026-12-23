// spec/frontend/projections.md, "Award, funding and settlement status are independent facts"
import type { ListedProject } from "../home/listing.ts";

export type NetworkPays = (network: string) => boolean;

const externalPrizeShare = (kind: string): boolean => kind.trim().toLowerCase().replace(/[ _]+/gu, "-") === "external-prize-share";

/** @throws {never} */
export function paymentsOn(project: ListedProject, networkPays: NetworkPays): boolean {
  return !externalPrizeShare(project.reward.kind) && (project.escrow?.deployments ?? []).some((deployment) => networkPays(deployment.network));
}

/** @throws {never} */
export function vaultStateLabel(project: ListedProject, networkPays: NetworkPays): string {
  if (externalPrizeShare(project.reward.kind)) return "Not applicable";
  if (!project.escrow?.deployments.length) return "Not set up";
  return paymentsOn(project, networkPays) ? "Live" : "Set up";
}
