// spec/contracts/solanaPrize.md, "The signer becomes the owner of a prize over an allowed mint whose window ends in the future and whose payout deadline falls 14 to 90 days after it"
import { describe, expect, it } from "vitest";
import { anchorDiscriminator } from "../src/chain/solana/instructions.ts";
import { prizeCreationsIn } from "../src/chain/solana/prize/creation.ts";

const fetched = (windowStart: bigint, windowEnd: bigint, payoutDeadline: bigint, statedAmount: bigint) => {
  const data = new Uint8Array(73);
  data.set(anchorDiscriminator("create_prize"), 0);
  const view = new DataView(data.buffer);
  view.setBigInt64(40, windowStart, true);
  view.setBigInt64(48, windowEnd, true);
  view.setBigInt64(56, payoutDeadline, true);
  data[64] = 0;
  view.setBigUint64(65, statedAmount, true);
  return {
    transaction: { message: { accountKeys: ["owner", "a", "b", "mint", "prize", "program"], header: { requiredSignatures: 1 }, instructions: [{ programIndex: 5, accounts: [0, 1, 2, 3, 4], data }] } },
    meta: { loadedWritable: [], loadedReadonly: [] },
  };
};

describe("solana prize creation", () => {
  it("skips an inverted window, an early deadline and a zero amount", () => {
    const at = { program: "program" } as never;
    expect(prizeCreationsIn(fetched(200n, 100n, 100n + 30n * 86_400n, 5n) as never, at)).toEqual([]);
    expect(prizeCreationsIn(fetched(100n, 200n, 300n, 5n) as never, at)).toEqual([]);
    expect(prizeCreationsIn(fetched(100n, 200n, 200n + 30n * 86_400n, 0n) as never, at)).toEqual([]);
    expect(prizeCreationsIn(fetched(100n, 200n, 200n + 30n * 86_400n, 5n) as never, at)).toHaveLength(1);
  });
});
