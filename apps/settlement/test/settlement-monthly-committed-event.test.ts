// spec/settlement/escrow.md, "Events apply once, in canonical block and event order"
import { assert, describe, it } from "@effect/vitest";
import type { Bytes32, EvmAddress, Hex } from "../src/chain/evm/abi.ts";
import { EVENT_TOPICS, type EscrowLog, decodeEscrowLogs } from "../src/chain/evm/events.ts";

const vault = "0x00000000000000000000000000000000000000aa" as EvmAddress;
const root = `0x${"33".repeat(32)}` as Bytes32;
const zeroRoot = `0x${"00".repeat(32)}` as Bytes32;

const word = (value: bigint): string => value.toString(16).padStart(64, "0");

function committedLog(period: number, allocationRoot: Bytes32, gross: bigint, awards: bigint): EscrowLog {
  return {
    address: vault,
    topics: [EVENT_TOPICS.MonthlyCommitted, `0x${word(BigInt(period))}` as Hex],
    data: `0x${allocationRoot.slice(2)}${word(gross)}${word(awards)}` as Hex,
    blockNumber: 1n,
    blockHash: `0x${"11".repeat(32)}` as Bytes32,
    transactionHash: `0x${"22".repeat(32)}` as Bytes32,
    logIndex: 0,
    removed: false,
  };
}

const kindOf = (log: EscrowLog) => decodeEscrowLogs(vault, [log])[0]?.kind;

describe("monthly committed logs", () => {
  it('refuses a zero-gross commitment the escrow can never emit (spec/settlement/escrow.md, "Events apply once, in canonical block and event order")', () => {
    assert.strictEqual(kindOf(committedLog(202612, root, 0n, 3n)), "malformed");
    assert.strictEqual(kindOf(committedLog(202612, root, 0n, 1n)), "malformed");
    assert.strictEqual(kindOf(committedLog(202612, zeroRoot, 100n, 3n)), "malformed");
    assert.strictEqual(kindOf(committedLog(202612, root, 100n, 0n)), "malformed");
  });

  it('keeps a genuine monthly commitment (spec/settlement/escrow.md, "Events apply once, in canonical block and event order")', () => {
    const decoded = decodeEscrowLogs(vault, [committedLog(202612, root, 100n, 3n)])[0];
    assert.strictEqual(decoded?.kind, "event");
    if (decoded?.kind === "event" && decoded.event.name === "MonthlyCommitted") {
      assert.strictEqual(decoded.event.period, 202612);
      assert.strictEqual(decoded.event.allocationRoot, root);
      assert.strictEqual(decoded.event.gross, 100n);
      assert.strictEqual(decoded.event.awards, 3n);
    }
  });
});
