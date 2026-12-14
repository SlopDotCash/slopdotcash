// spec/points/tangledAwards.md, "Story: Credit a merge on Charter's Tangled copy through a reviewed award"
import { describe, expect, it } from "vitest"
import { Effect } from "effect"
import { tangled } from "../src/programs/tangled.vibe"

describe("tangled arguments", () => {
  it("refuses blank clone, output and award paths with usage", async () => {
    await expect(Effect.runPromise(tangled(["prepare", "charter", "   ", "out.json"]))).resolves.toBe(2)
    await expect(Effect.runPromise(tangled(["finalize", "", "https://example.com/pr/1", "2026-12-14T00:00:00.000Z"]))).resolves.toBe(2)
  })
  it("refuses zero-width-only clone and award paths with usage", async () => {
    await expect(Effect.runPromise(tangled(["prepare", "charter", "\u200B", "out.json"]))).resolves.toBe(2)
    await expect(Effect.runPromise(tangled(["finalize", " \u2060 ", "https://example.com/pr/1", "2026-12-14T00:00:00.000Z"]))).resolves.toBe(2)
    await expect(Effect.runPromise(tangled(["prepare", "charter", "clone", "\u00AD"]))).resolves.toBe(2)
  })
})
