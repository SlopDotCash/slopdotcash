// spec/backend/identity.md, "The callback claims a pending flow once and clears its verifier before contacting GitHub"
import { assert, describe, it } from "@effect/vitest"
import { safeSiteHref } from "../src/identity/signInPage.ts"

const citation = `spec/backend/identity.md, "The callback claims a pending flow once and clears its verifier before contacting GitHub"`

describe("safeSiteHref", () => {
  it(`serves only a spelled-out site address on the failure page (${citation})`, () => {
    assert.deepStrictEqual([safeSiteHref("https://slop.cash/projects"), safeSiteHref("/projects"), safeSiteHref("https:evil.example"), safeSiteHref("https:\\\\evil.example"), safeSiteHref("ht\ttps://evil.example"), safeSiteHref("//evil.example"), safeSiteHref("javascript:alert(1)")], ["https://slop.cash/projects", "/projects", "/", "/", "/", "/", "/"])
  })
})
