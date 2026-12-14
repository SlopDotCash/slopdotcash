// spec/points/window.md, "Publication needs a verified complete census; a failure keeps the previous window"
import { describe, expect, it } from "vitest"
import { Effect } from "effect"
import { snapshot } from "../src/programs/snapshot.vibe"

describe("snapshot arguments", () => {
  it("refuses blank paths and outputs with usage", async () => {
    await expect(Effect.runPromise(snapshot(["pack", "   "]))).rejects.toThrow(/Usage: snapshot/)
    await expect(Effect.runPromise(snapshot(["restore", "https://example.com/snapshot.zip", ""]))).rejects.toThrow(/Usage: snapshot/)
    await expect(Effect.runPromise(snapshot(["extract-collected", "bundle.zip", " "]))).rejects.toThrow(/Usage: snapshot/)
  })

  it("refuses zero-width-only paths and outputs with usage", async () => {
    await expect(Effect.runPromise(snapshot(["pack", "\u200B"]))).rejects.toThrow(/Usage: snapshot/)
    await expect(Effect.runPromise(snapshot(["restore", "https://example.com/snapshot.zip", " \u2060 "]))).rejects.toThrow(/Usage: snapshot/)
    await expect(Effect.runPromise(snapshot(["extract-collected", "bundle.zip", "\u00AD"]))).rejects.toThrow(/Usage: snapshot/)
  })
})
