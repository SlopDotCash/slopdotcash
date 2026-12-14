// spec/operations/release.md, "Normal releases need verified registry and GitHub collections for this environment"
import { describe, expect, it } from "vitest"
import { Effect } from "effect"
import { release } from "../src/programs/release.vibe"

describe("release arguments", () => {
  it("refuses a blank path instead of resolving it as the current directory", async () => {
    await expect(Effect.runPromise(release(["scope", ""]))).rejects.toThrow(/usage: release coverage/)
    await expect(Effect.runPromise(release(["record", "   "]))).rejects.toThrow(/usage: release coverage/)
    await expect(Effect.runPromise(release(["verify-bundle", ""]))).rejects.toThrow(/usage: release coverage/)
  })
})
