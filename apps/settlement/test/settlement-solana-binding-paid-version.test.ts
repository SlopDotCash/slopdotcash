// spec/contracts/solanaEscrow.md, "Bind each actor's wallet with the attester and the wallet"
import { assert, describe, it } from "@effect/vitest";
import type { Account, Address } from "@repo/platform/chain/solanaWire";
import { BINDING_SIZE, accountDiscriminator, decodeBinding } from "../src/chain/solana/accounts.ts";

const program = "11111111111111111111111111111111" as Address;

function binding(version: bigint, paidVersion: bigint): Account {
  const data = new Uint8Array(BINDING_SIZE);
  data.set(accountDiscriminator("WalletBinding"), 0);
  const put = (at: number, value: bigint) => {
    let rest = value;
    for (let index = 0; index < 8; index++) {
      data[at + index] = Number(rest & 255n);
      rest >>= 8n;
    }
  };
  put(144, version);
  put(160, paidVersion);
  return { owner: program, executable: false, lamports: 1n, data } as Account;
}

describe("solana binding decoding", () => {
  it('refuses a binding paid through a version above its own (spec/contracts/solanaEscrow.md, "Bind each actor\'s wallet with the attester and the wallet")', () => {
    assert.deepStrictEqual(decodeBinding(binding(1n, 2n), program), { kind: "malformed", issue: "paidVersionAboveVersion" });
    assert.deepStrictEqual(decodeBinding(binding(0n, 1n), program), { kind: "malformed", issue: "paidVersionAboveVersion" });
  });

  it('keeps a binding paid through its own version or an earlier one (spec/contracts/solanaEscrow.md, "Bind each actor\'s wallet with the attester and the wallet")', () => {
    const paid = decodeBinding(binding(2n, 2n), program);
    assert.strictEqual(paid.kind, "decoded");
    if (paid.kind === "decoded") assert.strictEqual(paid.value.paidVersion, 2n);
    const unpaid = decodeBinding(binding(2n, 0n), program);
    assert.strictEqual(unpaid.kind, "decoded");
    if (unpaid.kind === "decoded") assert.strictEqual(unpaid.value.version, 2n);
  });
});
