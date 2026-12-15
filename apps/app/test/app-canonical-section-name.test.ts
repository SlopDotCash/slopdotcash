// spec/app/index.md, "An old address opens the page that replaced it"
import { assert, describe, it } from "@effect/vitest"
import { sectionOf } from "../src/address.ts"

const citation = `spec/app/index.md, "An old address opens the page that replaced it"`

describe("sectionOf", () => {
  it(`opens only a named section of an old address (${citation})`, () => {
    assert.deepStrictEqual(["awards", "funding", "constructor", "toString", "__proto__", ""].map((name) => sectionOf(name)), ["#monthly-awards", "#funding", "", "", "", ""])
  })
})
