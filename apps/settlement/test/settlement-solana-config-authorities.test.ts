// spec/contracts/solanaEscrow.md, "The owner creates a token or native project with the Config identity authority and fee recipient"
import { assert, describe, it } from "@effect/vitest";
import type { Account, Address } from "@repo/platform/chain/solanaWire";
import { CONFIG_SIZE, accountDiscriminator, decodeConfig } from "../src/chain/solana/accounts.ts";

const program = "11111111111111111111111111111111" as Address;

function config(identity: number, fee: number, rotation: number): Account {
  const data = new Uint8Array(CONFIG_SIZE);
  data.set(accountDiscriminator("Config"), 0);
  data.fill(identity, 8, 40);
  data.fill(fee, 40, 72);
  data.fill(rotation, 72, 104);
  data[104] = 254;
  return { owner: program, executable: false, lamports: 1n, data } as Account;
}

describe("solana config decoding", () => {
  it("refuses a config whose authorities are not separate and nonzero", () => {
    for (const bad of [config(1, 1, 3), config(1, 2, 1), config(1, 2, 2), config(0, 2, 3), config(1, 0, 3), config(1, 2, 0)]) {
      assert.deepStrictEqual(decodeConfig(bad, program), { kind: "malformed", issue: "configAuthoritiesNotSeparate" });
    }
  });

  it("keeps a config with three distinct nonzero authorities", () => {
    const decoded = decodeConfig(config(1, 2, 3), program);
    assert.strictEqual(decoded.kind, "decoded");
    if (decoded.kind === "decoded") assert.strictEqual(decoded.value.bump, 254);
  });
});
