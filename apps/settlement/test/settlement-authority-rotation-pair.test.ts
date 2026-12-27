import { assert, describe, it } from "@effect/vitest";
import type { Hex } from "../src/chain/evm/abi.ts";
import { decodeAuthorityRotation } from "../src/chain/evm/abi.ts";

const word = (value: bigint): Hex => `0x${value.toString(16).padStart(64, "0")}` as Hex;
const current = 0x1111111111111111111111111111111111111111n;
const proposed = 0x2222222222222222222222222222222222222222n;
const answers = (pending: bigint, effectiveAt: bigint) => ({
  identityAuthority: word(current),
  pendingIdentityAuthority: word(pending),
  identityAuthorityEffectiveAt: word(effectiveAt),
});

describe("identity authority rotation answers the factory never pairs", () => {
  it("refuses an effective time with no pending authority and a pending authority equal to the current one, while accepting the pairs the factory writes", () => {
    assert.deepStrictEqual(
      {
        effectiveWithoutPending: decodeAuthorityRotation(answers(0n, 1_700_000_000n)),
        pendingEqualsCurrent: decodeAuthorityRotation(answers(current, 1_700_000_000n)),
        noPending: decodeAuthorityRotation(answers(0n, 0n)),
        proposedPending: decodeAuthorityRotation(answers(proposed, 1_700_000_000n)),
      },
      {
        effectiveWithoutPending: undefined,
        pendingEqualsCurrent: undefined,
        noPending: { identityAuthority: "0x1111111111111111111111111111111111111111", pending: undefined },
        proposedPending: {
          identityAuthority: "0x1111111111111111111111111111111111111111",
          pending: { authority: "0x2222222222222222222222222222222222222222", effectiveAt: 1_700_000_000n },
        },
      },
    );
  });
});
