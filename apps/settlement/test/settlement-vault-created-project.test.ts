// spec/settlement/vaultSnapshots.md, "Only a reviewed registry binding can obtain totals"
import { assert, describe, it } from "@effect/vitest";
import type { EvmAddress, Hex } from "../src/chain/evm/abi.ts";
import { EVENT_TOPICS, type EscrowLog, decodeEscrowLogs } from "../src/chain/evm/events.ts";

const word = (value: string) => `0x${value.padStart(64, "0")}` as Hex;
const vault = "0x00000000000000000000000000000000000000aa" as EvmAddress;
const created = (projectId: string): EscrowLog => ({
  address: vault,
  topics: [EVENT_TOPICS.VaultCreated, word(projectId), word("bb"), word("aa")],
  data: `0x${"cc".padStart(64, "0")}${"0".padStart(64, "0")}${"6".padStart(64, "0")}` as Hex,
  blockNumber: 1n,
  blockHash: word("dd"),
  transactionHash: word("ee"),
  logIndex: 0,
  removed: false,
});

describe("VaultCreated decoding", () => {
  it('refuses a VaultCreated log naming the zero project (spec/settlement/vaultSnapshots.md, "Only a reviewed registry binding can obtain totals")', () => {
    const [decoded] = decodeEscrowLogs(vault, [created("0")]);
    assert.strictEqual(decoded?.kind, "malformed");
  });

  it('keeps a VaultCreated log naming a real project (spec/settlement/vaultSnapshots.md, "Only a reviewed registry binding can obtain totals")', () => {
    const [decoded] = decodeEscrowLogs(vault, [created("11")]);
    assert.strictEqual(decoded?.kind, "event");
    if (decoded?.kind === "event" && decoded.event.name === "VaultCreated") assert.strictEqual(decoded.event.decimals, 6);
  });
});
