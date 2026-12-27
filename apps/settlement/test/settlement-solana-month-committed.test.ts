// spec/settlement/monthlyCommitment.md, "Solana signs one freeze time and refuses a month whose source is already consumed"
import { assert, describe, it } from "@effect/vitest";
import type { Account, Address } from "@repo/platform/chain/solanaWire";
import { MONTH_SIZE, accountDiscriminator, decodeMonth } from "../src/chain/solana/accounts.ts";

const program = "11111111111111111111111111111111" as Address;

function month(committed: bigint, total: bigint): Account {
  const data = new Uint8Array(MONTH_SIZE);
  data.set(accountDiscriminator("MonthlyAllocation"), 0);
  const put = (at: number, value: bigint) => {
    for (let index = 0; index < 8; index++) data[at + index] = Number((value >> BigInt(index * 8)) & 255n);
  };
  put(76, committed);
  put(84, total);
  return { owner: program, executable: false, lamports: 1n, data } as Account;
}

describe("solana month decoding", () => {
  it('refuses a solana month that has committed more than its total (spec/settlement/monthlyCommitment.md, "Solana signs one freeze time and refuses a month whose source is already consumed")', () => {
    assert.deepStrictEqual(decodeMonth(month(11n, 10n), program), { kind: "malformed", issue: "invalidMonthAccounting" });
    assert.deepStrictEqual(decodeMonth(month(1n, 0n), program), { kind: "malformed", issue: "invalidMonthAccounting" });
  });

  it('keeps a solana month whose committed gross is within its total (spec/settlement/monthlyCommitment.md, "Solana signs one freeze time and refuses a month whose source is already consumed")', () => {
    const decoded = decodeMonth(month(10n, 10n), program);
    assert.strictEqual(decoded.kind, "decoded");
    if (decoded.kind === "decoded") assert.strictEqual(decoded.value.committed, 10n);
    assert.strictEqual(decodeMonth(month(0n, 10n), program).kind, "decoded");
    assert.strictEqual(decodeMonth(month(0n, 0n), program).kind, "decoded");
  });
});
