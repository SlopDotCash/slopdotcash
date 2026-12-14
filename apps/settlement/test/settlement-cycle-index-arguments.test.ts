// spec/points/payoutRecognition.md, "Only a paid recipient of a paid, settled monthly-pool cycle is recognized"
import { describe, expect, it } from "vitest"
import { Effect } from "effect"
import { cycleIndex } from "../src/programs/cycleIndex.vibe"

describe("cycleIndex arguments", () => {
  it("refuses blank values, flag-like values and a repeated --check", async () => {
    await expect(Effect.runPromise(cycleIndex(["--out", "   "]))).rejects.toThrow(/usage: cycle-index/)
    await expect(Effect.runPromise(cycleIndex(["--out", "--check"]))).rejects.toThrow(/usage: cycle-index/)
    await expect(Effect.runPromise(cycleIndex(["--out", "dist", "--check", "--check"]))).rejects.toThrow(/usage: cycle-index/)
  })
})
