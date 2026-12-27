// spec/contracts/solanaEscrow.md, "The owner vetoes the latest unpaid binding version once, inside a review window and within the cap"
import { assert, describe, it } from "@effect/vitest";
import type { Account, Address } from "@repo/platform/chain/solanaWire";
import { BINDING_SIZE, accountDiscriminator, decodeBinding } from "../src/chain/solana/accounts.ts";

const program = "11111111111111111111111111111111" as Address;

function binding(vetoCount: number): Account {
  const data = new Uint8Array(BINDING_SIZE);
  data.set(accountDiscriminator("WalletBinding"), 0);
  data[168] = vetoCount;
  return { owner: program, executable: false, lamports: 1n, data } as Account;
}

describe("solana binding decoding", () => {
  it('refuses a binding vetoed more times than the cap allows (spec/contracts/solanaEscrow.md, "The owner vetoes the latest unpaid binding version once, inside a review window and within the cap")', () => {
    assert.deepStrictEqual(decodeBinding(binding(4), program), { kind: "malformed", issue: "vetoCountAboveMax" });
    assert.deepStrictEqual(decodeBinding(binding(255), program), { kind: "malformed", issue: "vetoCountAboveMax" });
  });

  it('keeps a binding at or below the veto cap (spec/contracts/solanaEscrow.md, "The owner vetoes the latest unpaid binding version once, inside a review window and within the cap")', () => {
    const capped = decodeBinding(binding(3), program);
    assert.strictEqual(capped.kind, "decoded");
    if (capped.kind === "decoded") assert.strictEqual(capped.value.vetoCount, 3);
    const fresh = decodeBinding(binding(0), program);
    assert.strictEqual(fresh.kind, "decoded");
    if (fresh.kind === "decoded") assert.strictEqual(fresh.value.vetoCount, 0);
  });
});
