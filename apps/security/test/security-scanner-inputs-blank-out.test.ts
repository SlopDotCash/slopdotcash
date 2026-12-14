// spec/security/scanController.md, "A deployed release serves the scanner input list of its own commit"
import { describe, expect, it } from "vitest"
import { Effect } from "effect"
import { publishScannerInputs } from "../src/programs/inputs.vibe"

describe("publishScannerInputs arguments", () => {
  it("refuses a blank output directory with usage", async () => {
    await expect(Effect.runPromise(publishScannerInputs(["--out", "   "]))).rejects.toThrow(/usage: scanner-inputs/)
  })
})
