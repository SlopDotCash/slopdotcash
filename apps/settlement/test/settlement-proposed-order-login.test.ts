// spec/settlement/prizePots.md, "At most the 500 highest weights share the free balance"
import { assert, describe, it } from "@effect/vitest"
import { proposedOrder } from "../src/prizes/splitList.ts"

const citation = `spec/settlement/prizePots.md, "At most the 500 highest weights share the free balance"`

describe("proposedOrder", () => {
  it(`orders equal prize standings by login code units (${citation})`, () => {
    assert.deepStrictEqual(proposedOrder([{ login: "apple", amount: "10" }, { login: "Zebra", amount: "10" }, { login: "bob", amount: "20" }]).map((entry) => entry.login), ["bob", "Zebra", "apple"])
  })
})
