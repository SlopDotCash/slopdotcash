// spec/operations/release.md, "Every required check binds the same source and built artifact"
import { describe, expect, it } from "vitest"
import { Effect } from "effect"
import { evidence } from "../src/release/evidence/command.vibe"

describe("evidence arguments", () => {
  it("refuses blank bundle, deployment and directory arguments with usage", async () => {
    await expect(Effect.runPromise(evidence(["validate", "   "]))).rejects.toThrow(/usage: evidence/)
    await expect(Effect.runPromise(evidence(["capture", "bundle", " ", "log", "out"]))).rejects.toThrow(/usage: evidence/)
    await expect(Effect.runPromise(evidence(["agent-clients", ""]))).rejects.toThrow(/usage: evidence/)
  })
})
