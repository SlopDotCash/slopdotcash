// spec/contributor/publication.md, "The sitemap lists every fixed indexed page, each listed project and each published cycle, and no private route"
import { describe, expect, it } from "vitest"
import { Effect } from "effect"
import { site } from "../src/site/site.vibe"

describe("site arguments", () => {
  it("refuses a blank output directory with usage", async () => {
    await expect(Effect.runPromise(site(["--out", "   "]))).rejects.toThrow(/usage: site/)
    await expect(Effect.runPromise(site(["--out", "dist", "--registry", " "]))).rejects.toThrow(/usage: site/)
  })
})
