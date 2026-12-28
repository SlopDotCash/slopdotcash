// spec/settlement/escrow.md, "Events apply once, in canonical block and event order"
import { assert, describe, it } from "@effect/vitest";
import { EVENT_TOPICS, decodeEscrowLogs } from "../src/chain/evm/events.ts";
import type { EvmAddress, Hex } from "../src/chain/evm/abi.ts";

const factory = "0x1111111111111111111111111111111111111111" as EvmAddress;
const word = (value: bigint) => value.toString(16).padStart(64, "0");
const created = (token: bigint, decimals: bigint) =>
  decodeEscrowLogs(factory, [
    {
      address: factory,
      topics: [
        EVENT_TOPICS.VaultCreated,
        `0x${word(7n)}` as Hex,
        `0x${word(token)}` as Hex,
        `0x${word(0x2222222222222222222222222222222222222222n)}` as Hex,
      ],
      data: `0x${word(0x3333333333333333333333333333333333333333n)}${word(0n)}${word(decimals)}` as Hex,
      blockNumber: 1n,
      blockHash: `0x${word(2n)}` as Hex,
      transactionHash: `0x${word(3n)}` as Hex,
      logIndex: 0,
      removed: false,
    },
  ])[0];

const erc20 = 0x4444444444444444444444444444444444444444n;

describe("evm vault created native decimals", () => {
  it('refuses a native-token vault naming other than eighteen decimals (spec/settlement/escrow.md, "Events apply once, in canonical block and event order")', () => {
    assert.strictEqual(created(0n, 6n)?.kind, "malformed");
    assert.strictEqual(created(0n, 0n)?.kind, "malformed");
  });

  it('keeps a native-token vault at eighteen decimals readable (spec/settlement/escrow.md, "Events apply once, in canonical block and event order")', () => {
    assert.strictEqual(created(0n, 18n)?.kind, "event");
  });

  it('keeps an ERC-20 vault at its token decimals readable (spec/settlement/escrow.md, "Events apply once, in canonical block and event order")', () => {
    assert.strictEqual(created(erc20, 6n)?.kind, "event");
  });
});
