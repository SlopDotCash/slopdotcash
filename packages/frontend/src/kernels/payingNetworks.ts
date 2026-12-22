// spec/settlement/signer.md, "A signer stack signs only for its own networks, and production signs only enabled mainnets as the attester"; spec/frontend/projections.md, "Pool funding is Funded, Withdrawn or points only"
import { isNetworkKey, NETWORKS } from "@repo/settlement/kernels/networks";
import { mainnet, mainnetExecution, reviewedActivation } from "../../gen/settlement__signer.ts";

/** @throws {never} */
export function networkPays(rawNetwork: string): boolean {
  const network = rawNetwork.trim().toLowerCase().replace(/[ _]/gu, "-");
  if (!isNetworkKey(network)) return false;
  const service = NETWORKS[network].service;
  return !mainnet(service) || mainnetExecution(reviewedActivation, service);
}
