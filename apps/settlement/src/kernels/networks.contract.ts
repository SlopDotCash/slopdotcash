// spec/settlement/signer.md, "A signer stack signs only for its own networks, and production signs only enabled mainnets as the attester"; spec/settlement/money.md, "Contract amounts stay inside the unsigned integer range of their network"
import { Arbitrary } from "effect";
import { contract } from "vibestack/testing";
import { CHAINS, NETWORKS } from "./networks.ts";

export const networkRegistryIsFrozenBelowTheTopLevel = contract({
  input: Arbitrary.Constant(null),
  run: () => [
    Object.isFrozen(NETWORKS),
    Object.isFrozen(CHAINS),
    ...Object.values(NETWORKS).flatMap((network) => [Object.isFrozen(network), Object.isFrozen(network.assets), ...network.assets.map((asset) => Object.isFrozen(asset))]),
  ],
  invariant: (_, frozen) => frozen.every(Boolean),
});
