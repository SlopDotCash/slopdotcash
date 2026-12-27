// spec/settlement/bindingAuthority.md, "Only the current authority binds, for the current version and before expiry, with the wallet's own signature"
import { assert, describe, it } from "@effect/vitest";
import type { Bytes32, EvmAddress, Hex } from "../src/chain/evm/abi.ts";
import { EVENT_TOPICS, type EscrowLog, decodeEscrowLogs } from "../src/chain/evm/events.ts";

const vault = "0x00000000000000000000000000000000000000aa" as EvmAddress;
const current = "0x00000000000000000000000000000000000000bb";
const proposed = "0x00000000000000000000000000000000000000cc";
const zero = "0x0000000000000000000000000000000000000000";

const word = (address: string): Hex => `0x${"0".repeat(24)}${address.slice(2)}` as Hex;

function proposedLog(from: string, to: string, effectiveAt: bigint): EscrowLog {
  return {
    address: vault,
    topics: [EVENT_TOPICS.IdentityAuthorityRotationProposed, word(from), word(to)],
    data: `0x${effectiveAt.toString(16).padStart(64, "0")}` as Hex,
    blockNumber: 1n,
    blockHash: `0x${"11".repeat(32)}` as Bytes32,
    transactionHash: `0x${"22".repeat(32)}` as Bytes32,
    logIndex: 0,
    removed: false,
  };
}

const kindOf = (log: EscrowLog) => decodeEscrowLogs(vault, [log])[0]?.kind;

describe("identity authority rotation proposal logs", () => {
  it('refuses a proposal the factory can never emit (spec/settlement/bindingAuthority.md, "Only the current authority binds, for the current version and before expiry, with the wallet\'s own signature")', () => {
    assert.strictEqual(kindOf(proposedLog(zero, proposed, 1_800_000_000n)), "malformed");
    assert.strictEqual(kindOf(proposedLog(current, current, 1_800_000_000n)), "malformed");
    assert.strictEqual(kindOf(proposedLog(current, proposed, 0n)), "malformed");
    assert.strictEqual(kindOf(proposedLog(current, zero, 1_800_000_000n)), "malformed");
  });

  it('keeps a proposal from the current authority to a different one (spec/settlement/bindingAuthority.md, "Only the current authority binds, for the current version and before expiry, with the wallet\'s own signature")', () => {
    const decoded = decodeEscrowLogs(vault, [proposedLog(current, proposed, 1_800_000_000n)])[0];
    assert.strictEqual(decoded?.kind, "event");
    if (decoded?.kind === "event" && decoded.event.name === "IdentityAuthorityRotationProposed") {
      assert.strictEqual(decoded.event.current, current);
      assert.strictEqual(decoded.event.proposed, proposed);
      assert.strictEqual(decoded.event.effectiveAt, 1_800_000_000n);
    }
  });
});
