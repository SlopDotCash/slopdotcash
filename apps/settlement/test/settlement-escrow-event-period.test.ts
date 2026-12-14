// spec/settlement/escrow.md, "Events apply once, in canonical block and event order"
import { describe, expect, it } from "vitest";
import type { EvmAddress, Hex } from "../src/chain/evm/abi.ts";
import { EVENT_TOPICS, decodeEscrowLogs, type EscrowLog } from "../src/chain/evm/events.ts";

const source = "0x1111111111111111111111111111111111111111" as EvmAddress;
const word = (value: bigint): Hex => `0x${value.toString(16).padStart(64, "0")}` as Hex;
const pledged = (period: number): EscrowLog => ({
  address: source,
  topics: [EVENT_TOPICS.MonthPledged, word(BigInt(period))],
  data: word(1000n),
  blockNumber: 10n,
  blockHash: word(1n),
  transactionHash: word(2n),
  logIndex: 0,
  removed: false,
});

describe("escrow event periods", () => {
  it("refuses a MonthPledged event naming a month that does not exist", () => {
    expect(decodeEscrowLogs(source, [pledged(202613)])[0]).toMatchObject({ kind: "malformed", reason: "InvalidValues" });
    expect(decodeEscrowLogs(source, [pledged(202600)])[0]).toMatchObject({ kind: "malformed", reason: "InvalidValues" });
  });

  it("still decodes a MonthPledged event naming a real month", () => {
    expect(decodeEscrowLogs(source, [pledged(202612)])[0]).toMatchObject({ kind: "event", event: { name: "MonthPledged", period: 202612, amount: 1000n } });
  });
});
