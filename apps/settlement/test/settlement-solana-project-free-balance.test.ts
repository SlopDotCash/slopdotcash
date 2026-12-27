// spec/contracts/solanaEscrow.md, "The vault holds exactly the free, reserved and accrued funds plus uncredited transfers, above its rent reserve"
import { assert, describe, it } from "@effect/vitest";
import type { Account, Address } from "@repo/platform/chain/solanaWire";
import { PROJECT_SIZE, accountDiscriminator, decodeProject } from "../src/chain/solana/accounts.ts";

const program = "11111111111111111111111111111111" as Address;

function project(counters: { reserved?: bigint; deposited?: bigint; paid?: bigint; payoutFees?: bigint; withdrawnGross?: bigint }): Account {
  const data = new Uint8Array(PROJECT_SIZE);
  data.set(accountDiscriminator("Project"), 0);
  const put = (at: number, value: bigint) => {
    for (let index = 0; index < 8; index++) data[at + index] = Number((value >> BigInt(index * 8)) & 255n);
  };
  put(200, counters.reserved ?? 0n);
  put(208, counters.deposited ?? 0n);
  put(216, counters.paid ?? 0n);
  put(224, counters.payoutFees ?? 0n);
  put(232, counters.withdrawnGross ?? 0n);
  return { owner: program, executable: false, lamports: 1n, data } as Account;
}

describe("solana project decoding", () => {
  it('refuses a solana project whose counters make the free balance negative (spec/contracts/solanaEscrow.md, "The vault holds exactly the free, reserved and accrued funds plus uncredited transfers, above its rent reserve")', () => {
    assert.deepStrictEqual(decodeProject(project({ deposited: 100n, paid: 101n }), program), { kind: "malformed", issue: "negativeFreeBalance" });
    assert.deepStrictEqual(decodeProject(project({ deposited: 100n, paid: 60n, payoutFees: 10n, withdrawnGross: 20n, reserved: 11n }), program), { kind: "malformed", issue: "negativeFreeBalance" });
    assert.deepStrictEqual(decodeProject(project({ reserved: 1n }), program), { kind: "malformed", issue: "negativeFreeBalance" });
  });

  it('keeps a solana project whose free balance is zero or positive (spec/contracts/solanaEscrow.md, "The vault holds exactly the free, reserved and accrued funds plus uncredited transfers, above its rent reserve")', () => {
    assert.strictEqual(decodeProject(project({}), program).kind, "decoded");
    const decoded = decodeProject(project({ deposited: 100n, paid: 60n, payoutFees: 10n, withdrawnGross: 20n, reserved: 10n }), program);
    assert.strictEqual(decoded.kind, "decoded");
    if (decoded.kind === "decoded") assert.strictEqual(decoded.value.deposited, 100n);
  });
});
