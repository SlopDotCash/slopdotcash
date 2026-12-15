// spec/frontend/routes.md, "A fragment destination opens its section and stays aligned until it settles or the reader takes over"
import { assert, describe, it } from "@effect/vitest"
import { targetIdOf } from "../src/platform/hashScroll.ts"

const citation = `spec/frontend/routes.md, "A fragment destination opens its section and stays aligned until it settles or the reader takes over"`

describe("targetIdOf", () => {
  it(`reads a target only from a fragment (${citation})`, () => {
    assert.deepStrictEqual([targetIdOf("abc"), targetIdOf(""), targetIdOf("#abc"), targetIdOf("#a%20b")], ["", "", "abc", "a b"])
  })
})
