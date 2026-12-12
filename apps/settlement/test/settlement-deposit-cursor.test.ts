// spec/settlement/vaultDeposits.md, "A funders read that names a listed deposit continues the list after it"
import { assert, describe, it } from "@effect/vitest";
import { depositCursorOf } from "../src/public/deposits.vibe";

describe("depositCursorOf", () => {
  it('canonicalizes an EVM transaction id and refuses a transaction id from the other family (spec/settlement/vaultDeposits.md, "A funders read that names a listed deposit continues the list after it")', () => {
    const evm = "0xabcdefabcdefabcdefabcdefabcdefabcdefabcdefabcdefabcdefabcdefabcd";
    const solana = "8".repeat(87);
    assert.deepStrictEqual(depositCursorOf(new URLSearchParams({ before: `base-mainnet:${evm.toUpperCase().replace("0X", "0x")}:0` })), {
      network: "base-mainnet",
      transaction: evm,
      eventIndex: 0,
    });
    assert.deepStrictEqual(depositCursorOf(new URLSearchParams({ before: `solana-mainnet:${solana}:2` })), {
      network: "solana-mainnet",
      transaction: solana,
      eventIndex: 2,
    });
    assert.strictEqual(depositCursorOf(new URLSearchParams({ before: `solana-mainnet:${evm}:0` })), undefined);
    assert.strictEqual(depositCursorOf(new URLSearchParams({ before: `base-mainnet:${solana}:0` })), undefined);
  });
});
