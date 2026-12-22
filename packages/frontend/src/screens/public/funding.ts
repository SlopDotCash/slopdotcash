// spec/frontend/projections.md, "Award, funding and settlement status are independent facts"
import type { ListedProject } from "../home/listing.ts";

export type NetworkPays = (network: string) => boolean;

/** @throws {never} */
function recordedWord(value: string): string {
  return value.trim().toLowerCase();
}

function deploymentsOf(project: ListedProject): ReadonlyArray<string> {
  return (project.escrow?.deployments ?? []).map((deployment) => recordedWord(deployment.network)).filter((network) => network !== "");
}

/** @throws {never} */
export function paymentsOn(project: ListedProject, networkPays: NetworkPays): boolean {
  return recordedWord(project.reward.kind) !== "external-prize-share" && deploymentsOf(project).some((network) => networkPays(network));
}

/** @throws {never} */
export function vaultStateLabel(project: ListedProject, networkPays: NetworkPays): string {
  if (recordedWord(project.reward.kind) === "external-prize-share") return "Not applicable";
  if (deploymentsOf(project).length === 0) return "Not set up";
  return paymentsOn(project, networkPays) ? "Live" : "Set up";
}
