// spec/points/census.md, "Only a complete census is ready for publication"
import { describe, expect, it } from "vitest"
import { Effect } from "effect"
import { collectArguments } from "../src/collect/run/pipeline.vibe"

describe("collectArguments", () => {
  it("refuses a blank registry path", async () => {
    await expect(Effect.runPromise(collectArguments([""]))).rejects.toThrow(/Usage: collect/)
    await expect(Effect.runPromise(collectArguments(["   "]))).rejects.toThrow(/Usage: collect/)
    await expect(Effect.runPromise(collectArguments(["registry.json"]))).resolves.toEqual({ registryPath: "registry.json" })
  })
})
