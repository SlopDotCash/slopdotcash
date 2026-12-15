// spec/frontend/presentation.md, "The wordmark and footer domain follow the serving host"
import { assert, describe, it } from "@effect/vitest"
import { domainOf } from "../src/head.ts"

const citation = `spec/frontend/presentation.md, "The wordmark and footer domain follow the serving host"`

describe("domainOf", () => {
  it(`follows the serving host in any root spelling (${citation})`, () => {
    assert.deepStrictEqual([domainOf("slop.tech.."), domainOf("SLOP.TECH."), domainOf("slop.cash.."), domainOf("slop.tech")], ["slop.tech", "slop.tech", "slop.cash", "slop.tech"])
  })
})
