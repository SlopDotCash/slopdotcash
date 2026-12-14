// spec/points/census.md, "Collection starts only for a collected project and never moves its window back"
import { describe, expect, it } from "vitest"
import { Effect } from "effect"
import { registry } from "../src/programs/registry.vibe"

describe("registry arguments", () => {
  it("refuses a blank snapshot input or registry output with usage", async () => {
    await expect(Effect.runPromise(registry(["   ", "registry.json"]))).rejects.toThrow(/Usage: registry/)
    await expect(Effect.runPromise(registry(["snapshot.json", ""]))).rejects.toThrow(/Usage: registry/)
  })
})
