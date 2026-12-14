// spec/fees/runtime.md, "The preflight refuses an incomplete live configuration"
import { describe, expect, it } from "vitest"
import { Effect } from "effect"
import { inspectFeeWorker } from "../src/programs/inspectFeeWorker.vibe"

describe("inspectFeeWorker arguments", () => {
  it("refuses a blank root with usage", async () => {
    await expect(Effect.runPromise(inspectFeeWorker([""]))).rejects.toThrow(/usage:/)
    await expect(Effect.runPromise(inspectFeeWorker(["   ", "production"]))).rejects.toThrow(/usage:/)
  })
})
