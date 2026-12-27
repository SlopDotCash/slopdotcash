// spec/fees/conversion.md, "A successful claim credits the amount of its single FeesClaimed event for this fee wallet, which must be positive"
import { assert, describe, it } from "@effect/vitest";
import { EVENT_TOPICS, type EscrowLog, decodeEscrowLogs } from "../src/chain/evm/events.ts";
import type { EvmAddress, Hex } from "../src/chain/evm/abi.ts";

const vault = "0x1111111111111111111111111111111111111111" as EvmAddress;
const word = (hex: string): Hex => `0x${hex.padStart(64, "0")}` as Hex;

function feesClaimed(recipient: string, amount: bigint): EscrowLog {
  return {
    address: vault,
    topics: [EVENT_TOPICS.FeesClaimed, word(recipient.slice(2))],
    data: word(amount.toString(16)),
    blockNumber: 10n,
    blockHash: word("aa"),
    transactionHash: word("bb"),
    logIndex: 0,
    removed: false,
  };
}

describe("FeesClaimed escrow event values", () => {
  it("refuses a zero amount or zero recipient while keeping a positive claim to a fee wallet", () => {
    const kindOf = (recipient: string, amount: bigint) => {
      const [decoded] = decodeEscrowLogs(vault, [feesClaimed(recipient, amount)]);
      return decoded?.kind === "malformed" ? `${decoded.kind}:${decoded.reason}` : decoded?.kind;
    };
    assert.deepStrictEqual(
      {
        valid: kindOf("0x2222222222222222222222222222222222222222", 5n),
        zeroAmount: kindOf("0x2222222222222222222222222222222222222222", 0n),
        zeroRecipient: kindOf("0x0000000000000000000000000000000000000000", 5n),
        zeroBoth: kindOf("0x0000000000000000000000000000000000000000", 0n),
      },
      {
        valid: "event",
        zeroAmount: "malformed:InvalidValues",
        zeroRecipient: "malformed:InvalidValues",
        zeroBoth: "malformed:InvalidValues",
      },
    );
  });
});
