// spec/contracts/solanaEscrow.md, "The vault holds exactly the free, reserved and accrued funds plus uncredited transfers, above its rent reserve"
import { assert, describe, it } from "@effect/vitest";
import type { Account, Address } from "@repo/platform/chain/solanaWire";
import { AWARD_SIZE, accountDiscriminator, decodeAward } from "../src/chain/solana/accounts.ts";

const program = "11111111111111111111111111111111" as Address;

function award(committedAt: bigint): Account {
  const data = new Uint8Array(AWARD_SIZE);
  data.set(accountDiscriminator("Obligation"), 0);
  const word = committedAt < 0n ? committedAt + (1n << 64n) : committedAt;
  for (let index = 0; index < 8; index++) data[137 + index] = Number((word >> BigInt(index * 8)) & 255n);
  return { owner: program, executable: false, lamports: 1n, data } as Account;
}

describe("solana award decoding", () => {
  it('refuses a solana award committed at or before the epoch (spec/contracts/solanaEscrow.md, "The vault holds exactly the free, reserved and accrued funds plus uncredited transfers, above its rent reserve")', () => {
    assert.deepStrictEqual(decodeAward(award(0n), program), { kind: "malformed", issue: "invalidCommittedAt" });
    assert.deepStrictEqual(decodeAward(award(-86_400n), program), { kind: "malformed", issue: "invalidCommittedAt" });
  });

  it('keeps a solana award committed after the epoch (spec/contracts/solanaEscrow.md, "The vault holds exactly the free, reserved and accrued funds plus uncredited transfers, above its rent reserve")', () => {
    const decoded = decodeAward(award(1_800_000_000n), program);
    assert.strictEqual(decoded.kind, "decoded");
    if (decoded.kind === "decoded") assert.strictEqual(decoded.value.committedAt, 1_800_000_000n);
    assert.strictEqual(decodeAward(award(1n), program).kind, "decoded");
  });
});
