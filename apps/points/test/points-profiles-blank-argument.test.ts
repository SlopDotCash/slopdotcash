// spec/points/profiles.md, "A profile census carries the counts of removed repositories forward"
import { describe, expect, it } from "vitest"
import { Effect } from "effect"
import { profiles } from "../src/programs/profiles.vibe"

describe("profiles arguments", () => {
  it("refuses blank census and output paths with usage", async () => {
    await expect(Effect.runPromise(profiles(["extend", "   "]))).rejects.toThrow(/Usage:/)
    await expect(Effect.runPromise(profiles(["publish", "census.json", ""]))).rejects.toThrow(/Usage:/)
    await expect(Effect.runPromise(profiles(["collect", " ", "out.json"]))).rejects.toThrow(/Usage:/)
  })
})
