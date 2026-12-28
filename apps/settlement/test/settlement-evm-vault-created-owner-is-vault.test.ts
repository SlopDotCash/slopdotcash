// spec/settlement/escrow.md, "Events apply once, in canonical block and event order"
import { assert, describe, it } from "@effect/vitest";
import { EVENT_TOPICS, decodeEscrowLogs } from "../src/chain/evm/events.ts";
import type { EvmAddress, Hex } from "../src/chain/evm/abi.ts";

const factory = "0x1111111111111111111111111111111111111111" as EvmAddress;
const word = (value: bigint) => value.toString(16).padStart(64, "0");
const vaultCreated = (vault: bigint, owner: bigint) =>
  decodeEscrowLogs(factory, [
    {
      address: factory,
      topics: [EVENT_TOPICS.VaultCreated, `0x${word(9n)}` as Hex, `0x${word(0n)}` as Hex, `0x${word(vault)}` as Hex],
      data: `0x${word(owner)}${word(0n)}${word(18n)}` as Hex,
      blockNumber: 1n,
      blockHash: `0x${word(2n)}` as Hex,
      transactionHash: `0x${word(3n)}` as Hex,
      logIndex: 0,
      removed: false,
    },
  ])[0];

describe("evm vault created owner", () => {
  it('refuses a vault whose owner is the vault itself (spec/settlement/escrow.md, "Events apply once, in canonical block and event order")', () => {
    const vault = 0x2222222222222222222222222222222222222222n;
    assert.strictEqual(vaultCreated(vault, vault)?.kind, "malformed");
  });

  it('keeps a vault with a distinct owner readable (spec/settlement/escrow.md, "Events apply once, in canonical block and event order")', () => {
    assert.strictEqual(
      vaultCreated(0x2222222222222222222222222222222222222222n, 0x3333333333333333333333333333333333333333n)?.kind,
      "event",
    );
  });
});
