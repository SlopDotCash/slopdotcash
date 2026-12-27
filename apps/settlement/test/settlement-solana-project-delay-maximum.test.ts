// spec/contracts/solanaEscrow.md, "The owner creates a token or native project with the Config's identity authority and fee recipient"
import { assert, describe, it } from "@effect/vitest";
import type { Account, Address } from "@repo/platform/chain/solanaWire";
import { PROJECT_SIZE, accountDiscriminator, decodeProject } from "../src/chain/solana/accounts.ts";

const program = "11111111111111111111111111111111" as Address;

function project(delays: { bindingDelay?: bigint; rotationDelay?: bigint }): Account {
  const data = new Uint8Array(PROJECT_SIZE);
  data.set(accountDiscriminator("Project"), 0);
  const put = (at: number, value: bigint) => {
    let rest = value < 0n ? value + (1n << 64n) : value;
    for (let index = 0; index < 8; index++) {
      data[at + index] = Number(rest & 255n);
      rest >>= 8n;
    }
  };
  put(249, delays.bindingDelay ?? 0n);
  put(298, delays.rotationDelay ?? 0n);
  return { owner: program, executable: false, lamports: 1n, data } as Account;
}

describe("solana project decoding", () => {
  it('refuses a solana project delay above the program maximum (spec/contracts/solanaEscrow.md, "The owner creates a token or native project with the Config\'s identity authority and fee recipient")', () => {
    assert.deepStrictEqual(decodeProject(project({ bindingDelay: 2592001n }), program), { kind: "malformed", issue: "delayAboveMaximum" });
    assert.deepStrictEqual(decodeProject(project({ rotationDelay: 7776001n }), program), { kind: "malformed", issue: "delayAboveMaximum" });
  });

  it('keeps a solana project delay at or below the program maximum (spec/contracts/solanaEscrow.md, "The owner creates a token or native project with the Config\'s identity authority and fee recipient")', () => {
    assert.strictEqual(decodeProject(project({}), program).kind, "decoded");
    const decoded = decodeProject(project({ bindingDelay: 2592000n, rotationDelay: 7776000n }), program);
    assert.strictEqual(decoded.kind, "decoded");
    if (decoded.kind === "decoded") {
      assert.strictEqual(decoded.value.bindingDelay, 2592000n);
      assert.strictEqual(decoded.value.rotationDelay, 7776000n);
    }
  });
});
