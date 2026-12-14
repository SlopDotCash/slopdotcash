// spec/settlement/unsafeDestinations.md, "Story: Keep accepted cycle files and unsafe-destination evidence on a trusted base"
import { describe, expect, it } from "vitest"
import { Effect } from "effect"
import { unsafeDestinations } from "../src/programs/unsafeDestinations.vibe"

describe("unsafeDestinations arguments", () => {
  it("refuses blank, padded and non-sha revisions with usage", async () => {
    const sha = "a".repeat(40)
    await expect(Effect.runPromise(unsafeDestinations(["   ", sha]))).rejects.toThrow(/Usage: unsafe-destinations/)
    await expect(Effect.runPromise(unsafeDestinations([sha, ` ${sha} `]))).rejects.toThrow(/Usage: unsafe-destinations/)
    await expect(Effect.runPromise(unsafeDestinations(["main", sha]))).rejects.toThrow(/Usage: unsafe-destinations/)
  })
})
