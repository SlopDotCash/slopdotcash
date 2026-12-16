// spec/settlement/money.md, "Contract amounts stay inside the unsigned integer range of their network"
import { Arbitrary } from "effect";
import { contract } from "vibestack/testing";
import { type Family, maxBaseUnitsFor, MAX_BASE_UNITS, MAX_SOLANA_BASE_UNITS, withinNetworkRange } from "./amounts.ts";

const families = ["evm", "solana", "unknown", ""] as const;

export const anUnknownFamilyNamesNoNetworkCeiling = contract({
  input: Arbitrary.Constant(families),
  run: (all) => all.map((family) => ({
    ceiling: maxBaseUnitsFor(family as unknown as Family),
    oneWithin: withinNetworkRange(1n, family as unknown as Family),
  })),
  deterministic: true,
  invariant: (_all, outcomes) =>
    outcomes[0]?.ceiling === MAX_BASE_UNITS && outcomes[0]?.oneWithin === true
    && outcomes[1]?.ceiling === MAX_SOLANA_BASE_UNITS && outcomes[1]?.oneWithin === true
    && outcomes[2]?.ceiling === 0n && outcomes[2]?.oneWithin === false
    && outcomes[3]?.ceiling === 0n && outcomes[3]?.oneWithin === false,
});
