// spec/contracts/solanaEscrow.md, "The vault holds exactly the free, reserved and accrued funds plus uncredited transfers, above its rent reserve"
import { assert, describe, it } from "@effect/vitest";
import type { Account, Address } from "@repo/platform/chain/solanaWire";
import { PROJECT_SIZE, accountDiscriminator, decodeProject } from "../src/chain/solana/accounts.ts";

const program = "11111111111111111111111111111111" as Address;

function project(purpose: number, monthlyCap: bigint, monthlyEnabled: boolean): Account {
  const data = new Uint8Array(PROJECT_SIZE);
  data.set(accountDiscriminator("Project"), 0);
  data[306] = purpose;
  for (let index = 0; index < 8; index++) data[307 + index] = Number((monthlyCap >> BigInt(index * 8)) & 255n);
  data[315] = monthlyEnabled ? 1 : 0;
  return { owner: program, executable: false, lamports: 1n, data } as Account;
}

describe("solana project decoding", () => {
  it('refuses a bounty solana project carrying a monthly commitment (spec/contracts/solanaEscrow.md, "The vault holds exactly the free, reserved and accrued funds plus uncredited transfers, above its rent reserve")', () => {
    assert.deepStrictEqual(decodeProject(project(1, 10n, true), program), { kind: "malformed", issue: "bountyMonthlyCommitment" });
    assert.deepStrictEqual(decodeProject(project(1, 10n, false), program), { kind: "malformed", issue: "bountyMonthlyCommitment" });
    assert.deepStrictEqual(decodeProject(project(2, 0n, true), program), { kind: "malformed", issue: "bountyMonthlyCommitment" });
  });

  it('keeps projects whose monthly commitment the program can hold (spec/contracts/solanaEscrow.md, "The vault holds exactly the free, reserved and accrued funds plus uncredited transfers, above its rent reserve")', () => {
    assert.strictEqual(decodeProject(project(1, 0n, false), program).kind, "decoded");
    assert.strictEqual(decodeProject(project(2, 0n, false), program).kind, "decoded");
    assert.strictEqual(decodeProject(project(0, 10n, true), program).kind, "decoded");
    assert.strictEqual(decodeProject(project(0, 0n, false), program).kind, "decoded");
  });
});
