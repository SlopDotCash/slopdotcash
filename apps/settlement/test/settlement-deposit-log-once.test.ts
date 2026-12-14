// spec/settlement/vaultDeposits.md, "A record row is a positive amount of one finalized deposit event"
import { assert, describe, it } from "@effect/vitest"
import { EVENT_TOPICS } from "../src/chain/evm/events.ts"
import { evmDeposits } from "../src/deposits/decode.ts"

const citation = `spec/settlement/vaultDeposits.md, "A record row is a positive amount of one finalized deposit event"`

describe("evmDeposits", () => {
  it(`records each finalized deposit log once (${citation})`, () => {
    const vault = "0x2222222222222222222222222222222222222222"
    const word = (value: bigint) => `0x${value.toString(16).padStart(64, "0")}`
    const log = { address: vault, topics: [EVENT_TOPICS.Deposited, word(3n)], data: word(10n), blockNumber: 5n, blockHash: word(9n), transactionHash: word(7n), logIndex: 1, removed: false }
    const other = { ...log, logIndex: 2 }
    assert.deepStrictEqual([evmDeposits(vault, [log, log], { from: 1n, to: 9n }).kind, evmDeposits(vault, [log, other], { from: 1n, to: 9n }).kind], ["malformed", "decoded"])
  })
})
