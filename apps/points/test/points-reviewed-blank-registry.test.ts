// spec/points/reviewedHistory.md, "Story: Apply a reviewed historical packet only as the owner reviewed it"
import { describe, expect, it } from "vitest"
import { Effect } from "effect"
import { reviewed } from "../src/programs/reviewed.vibe"

describe("reviewed arguments", () => {
  it("refuses a blank registry path with usage", async () => {
    const digest = "a".repeat(64)
    await expect(Effect.runPromise(reviewed(["   ", "--reviewed-sha256", digest]))).rejects.toThrow(/usage|Usage/)
    await expect(Effect.runPromise(reviewed(["", "--reviewed-sha256", digest, "--apply"]))).rejects.toThrow(/usage|Usage/)
    await expect(Effect.runPromise(reviewed(["\u200B", "--reviewed-sha256", digest]))).rejects.toThrow(/usage|Usage/)
    await expect(Effect.runPromise(reviewed([" \u2060 ", "--reviewed-sha256", digest, "--apply"]))).rejects.toThrow(/usage|Usage/)
  })
})
