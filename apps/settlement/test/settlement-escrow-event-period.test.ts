// spec/settlement/escrow.md, "Events apply once, in canonical block and event order"
import { assert, describe, it } from "@effect/vitest";
import type { EvmAddress, Hex } from "../src/chain/evm/abi.ts";
import { EVENT_TOPICS, type EscrowLog, decodeEscrowLogs } from "../src/chain/evm/events.ts";

const vault = "0x1111111111111111111111111111111111111111" as EvmAddress;
const word = (value: bigint) => `0x${value.toString(16).padStart(64, "0")}` as Hex;
const digest = `0x${"ab".repeat(32)}` as Hex;

const log = (topic: Hex, period: number, data: ReadonlyArray<Hex>): EscrowLog => ({
  address: vault,
  topics: [topic, word(BigInt(period))],
  data: `0x${data.map((entry) => entry.slice(2)).join("")}` as Hex,
  blockNumber: 1n,
  blockHash: digest,
  transactionHash: digest,
  logIndex: 0,
  removed: false,
});

const periodLogs = (period: number): ReadonlyArray<EscrowLog> => [
  log(EVENT_TOPICS.MonthlyCommitted, period, [digest, word(10n), word(1n)]),
  log(EVENT_TOPICS.MonthlyReserved, period, [digest, digest, word(10n), word(10n), word(1n), word(1n)]),
  log(EVENT_TOPICS.MonthlyReserveReleased, period, [digest, word(10n), word(5n)]),
  log(EVENT_TOPICS.MonthPledged, period, [word(10n)]),
  log(EVENT_TOPICS.PledgeClosed, period, [word(10n), word(1n)]),
];

describe("escrow event period decoding", () => {
  it('refuses period-bearing escrow events naming no calendar month (spec/settlement/escrow.md, "Events apply once, in canonical block and event order")', () => {
    for (const period of [0, 202600, 202613]) {
      for (const entry of periodLogs(period)) {
        const [decoded] = decodeEscrowLogs(vault, [entry]);
        assert.strictEqual(decoded?.kind, "malformed");
        assert.strictEqual(decoded?.kind === "malformed" ? decoded.reason : undefined, "InvalidValues");
      }
    }
  });

  it('keeps period-bearing escrow events naming a real month (spec/settlement/escrow.md, "Events apply once, in canonical block and event order")', () => {
    for (const entry of periodLogs(202612)) {
      const [decoded] = decodeEscrowLogs(vault, [entry]);
      assert.strictEqual(decoded?.kind, "event");
    }
  });
});
