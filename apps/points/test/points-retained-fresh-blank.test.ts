// spec/points/retainedFreshness.md, "Story: A retained release never moves production back to older data"
import { describe, expect, it } from "vitest"
import { Effect } from "effect"
import { retainedFresh } from "../src/programs/retainedFresh.vibe"

describe("retainedFresh arguments", () => {
  it("refuses a blank bundle or registry with usage", async () => {
    await expect(Effect.runPromise(retainedFresh(["   ", "registry.json"]))).rejects.toThrow(/Usage: retained-fresh/)
    await expect(Effect.runPromise(retainedFresh(["bundle", ""]))).rejects.toThrow(/Usage: retained-fresh/)
  })

  it("refuses a zero-width-only bundle or registry with usage", async () => {
    await expect(Effect.runPromise(retainedFresh(["\u200B", "registry.json"]))).rejects.toThrow(/Usage: retained-fresh/)
    await expect(Effect.runPromise(retainedFresh(["bundle", " \u2060 "]))).rejects.toThrow(/Usage: retained-fresh/)
    await expect(Effect.runPromise(retainedFresh(["\u00AD", "registry.json"]))).rejects.toThrow(/Usage: retained-fresh/)
  })
})
