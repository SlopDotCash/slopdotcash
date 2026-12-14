// spec/fees/buybackRpc.md, "Operator qualification checks the expected Worker and an independent finalized block"
import { describe, expect, it } from "vitest"
import { Effect } from "effect"
import { qualifyRobinhoodRpc } from "../src/programs/robinhoodRpc.vibe"

describe("qualifyRobinhoodRpc arguments", () => {
  it("refuses a blank tail event file with usage", async () => {
    await expect(Effect.runPromise(qualifyRobinhoodRpc(["123e4567-e89b-12d3-a456-426614174000", "   "]))).rejects.toThrow(/usage:/)
  })
})
