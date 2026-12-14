// spec/operations/escrowQualification.md, "Story: Qualify escrow one network at a time with an explicitly approved scope"
import { describe, expect, it } from "vitest"
import { Effect } from "effect"
import { escrow } from "../src/qualification/escrow/escrow.vibe"

describe("escrow arguments", () => {
  it("refuses a blank ledger path with usage", async () => {
    const access = { urls: [], registry: [] } as never
    await expect(Effect.runPromise(escrow(["status", "   "], access))).rejects.toThrow(/usage:/)
    await expect(Effect.runPromise(escrow(["init", " "], access))).rejects.toThrow(/usage:/)
  })
})
