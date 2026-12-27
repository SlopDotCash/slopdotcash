// spec/contracts/solanaEscrow.md, "The vault holds exactly the free, reserved and accrued funds plus uncredited transfers, above its rent reserve"
import { assert, describe, it } from "@effect/vitest";
import type { Account, Address } from "@repo/platform/chain/solanaWire";
import { PROJECT_SIZE, accountDiscriminator, decodeProject } from "../src/chain/solana/accounts.ts";

const program = "11111111111111111111111111111111" as Address;

function project(bindingDelay: bigint, rotationDelay: bigint): Account {
  const data = new Uint8Array(PROJECT_SIZE);
  data.set(accountDiscriminator("Project"), 0);
  const put = (at: number, value: bigint) => {
    const word = value < 0n ? value + (1n << 64n) : value;
    for (let index = 0; index < 8; index++) data[at + index] = Number((word >> BigInt(index * 8)) & 255n);
  };
  put(249, bindingDelay);
  put(298, rotationDelay);
  return { owner: program, executable: false, lamports: 1n, data } as Account;
}

describe("solana project decoding", () => {
  it('refuses a solana project with a negative delay (spec/contracts/solanaEscrow.md, "The vault holds exactly the free, reserved and accrued funds plus uncredited transfers, above its rent reserve")', () => {
    assert.deepStrictEqual(decodeProject(project(-1n, 0n), program), { kind: "malformed", issue: "invalidDelay" });
    assert.deepStrictEqual(decodeProject(project(0n, -86_400n), program), { kind: "malformed", issue: "invalidDelay" });
  });

  it('keeps a solana project whose delays are not negative (spec/contracts/solanaEscrow.md, "The vault holds exactly the free, reserved and accrued funds plus uncredited transfers, above its rent reserve")', () => {
    const decoded = decodeProject(project(259_200n, 7_776_000n), program);
    assert.strictEqual(decoded.kind, "decoded");
    if (decoded.kind === "decoded") {
      assert.strictEqual(decoded.value.bindingDelay, 259_200n);
      assert.strictEqual(decoded.value.rotationDelay, 7_776_000n);
    }
    assert.strictEqual(decodeProject(project(0n, 0n), program).kind, "decoded");
  });
});
