// spec/contracts/solanaEscrow.md, "Each period has one month within the cap at admission, and outstanding gross is the sum of unsettled totals"
import { assert, describe, it } from "@effect/vitest";
import type { Account, Address } from "@repo/platform/chain/solanaWire";
import { MONTH_SIZE, accountDiscriminator, decodeMonth } from "../src/chain/solana/accounts.ts";

const program = "11111111111111111111111111111111" as Address;

function month(committed: bigint, released: bigint): Account {
  const data = new Uint8Array(MONTH_SIZE);
  data.set(accountDiscriminator("MonthlyAllocation"), 0);
  const put = (at: number, value: bigint) => {
    for (let index = 0; index < 8; index++) data[at + index] = Number((value >> BigInt(index * 8)) & 255n);
  };
  put(76, committed);
  put(84, 100n);
  put(92, released);
  return { owner: program, executable: false, lamports: 1n, data } as Account;
}

describe("solana month decoding", () => {
  it('refuses a solana month that released more than it committed (spec/contracts/solanaEscrow.md, "Each period has one month within the cap at admission, and outstanding gross is the sum of unsettled totals")', () => {
    assert.deepStrictEqual(decodeMonth(month(40n, 41n), program), { kind: "malformed", issue: "releasedExceedsCommitted" });
    assert.deepStrictEqual(decodeMonth(month(0n, 1n), program), { kind: "malformed", issue: "releasedExceedsCommitted" });
  });

  it('keeps a solana month whose released does not exceed committed (spec/contracts/solanaEscrow.md, "Each period has one month within the cap at admission, and outstanding gross is the sum of unsettled totals")', () => {
    const decoded = decodeMonth(month(40n, 40n), program);
    assert.strictEqual(decoded.kind, "decoded");
    if (decoded.kind === "decoded") assert.strictEqual(decoded.value.released, 40n);
    assert.strictEqual(decodeMonth(month(0n, 0n), program).kind, "decoded");
  });
});
