// spec/contracts/solanaEscrow.md, "Reserves are exactly the unpaid awards plus outstanding monthly gross, and paid totals are exactly the paid awards"
import { assert, describe, it } from "@effect/vitest";
import type { Account, Address } from "@repo/platform/chain/solanaWire";
import { PROJECT_SIZE, accountDiscriminator, decodeProject } from "../src/chain/solana/accounts.ts";

const program = "11111111111111111111111111111111" as Address;

function project(counters: { reserved?: bigint; monthlyOutstanding?: bigint }): Account {
  const data = new Uint8Array(PROJECT_SIZE);
  data.set(accountDiscriminator("Project"), 0);
  const put = (at: number, value: bigint) => {
    for (let index = 0; index < 8; index++) data[at + index] = Number((value >> BigInt(index * 8)) & 255n);
  };
  put(200, counters.reserved ?? 0n);
  put(324, counters.monthlyOutstanding ?? 0n);
  return { owner: program, executable: false, lamports: 1n, data } as Account;
}

describe("solana project decoding", () => {
  it('refuses a solana project whose monthly outstanding exceeds its reserves (spec/contracts/solanaEscrow.md, "Reserves are exactly the unpaid awards plus outstanding monthly gross, and paid totals are exactly the paid awards")', () => {
    assert.deepStrictEqual(decodeProject(project({ reserved: 10n, monthlyOutstanding: 11n }), program), { kind: "malformed", issue: "monthlyOutstandingExceedsReserved" });
    assert.deepStrictEqual(decodeProject(project({ monthlyOutstanding: 1n }), program), { kind: "malformed", issue: "monthlyOutstandingExceedsReserved" });
  });

  it('keeps a solana project whose monthly outstanding fits its reserves (spec/contracts/solanaEscrow.md, "Reserves are exactly the unpaid awards plus outstanding monthly gross, and paid totals are exactly the paid awards")', () => {
    assert.strictEqual(decodeProject(project({}), program).kind, "decoded");
    const decoded = decodeProject(project({ reserved: 10n, monthlyOutstanding: 10n }), program);
    assert.strictEqual(decoded.kind, "decoded");
    if (decoded.kind === "decoded") assert.strictEqual(decoded.value.monthlyOutstanding, 10n);
  });
});
