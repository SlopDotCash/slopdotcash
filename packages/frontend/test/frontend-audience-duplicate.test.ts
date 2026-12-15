// spec/frontend/presentation.md, "Home offers a Contributor / Maintainer switch whose journey sets the heading, the prompt and every agent's skill address together"
import { assert, describe, it } from "@effect/vitest"
import { journeyOf } from "../src/screens/home/audience.ts"

const citation = `spec/frontend/presentation.md, "Home offers a Contributor / Maintainer switch whose journey sets the heading, the prompt and every agent's skill address together"`

describe("journeyOf", () => {
  it(`reads a journey only from one audience value (${citation})`, () => {
    const at = (href: string) => journeyOf(new URL(href))
    assert.deepStrictEqual([at("https://slop.cash/?audience=maintainer&audience=contributor"), at("https://slop.cash/?audience=maintainer&audience=maintainer"), at("https://slop.cash/?audience=maintainer")], ["Contributor", "Maintainer", "Maintainer"])
  })
})
