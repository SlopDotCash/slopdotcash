// spec/slopbot/valueEvidence.md, "Line counts come from the exact patch or from hash-verified file text, and must sum to the commit's totals"
import { assert, describe, it } from "@effect/vitest";
import { exactJsonIdentity } from "../src/value/proofs/manifest.ts";

const citation = `spec/slopbot/valueEvidence.md, "Line counts come from the exact patch or from hash-verified file text, and must sum to the commit's totals"`

describe("exactJsonIdentity", () => {
  it(`bounds manifest identity nesting depth (${citation})`, () => {
    assert.deepStrictEqual([exactJsonIdentity("[".repeat(100) + "]".repeat(100)), exactJsonIdentity("{\"a\":1,\"a\":2}"), exactJsonIdentity("{\"name\":\"x\"}") !== null, exactJsonIdentity("[".repeat(10) + "]".repeat(10)) !== null], [null, null, true, true])
  })
})
