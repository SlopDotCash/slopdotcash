// spec/settlement/keeperLifecycle.md, "Off and failed preflight settle without invoking a signer"
import { describe, expect, it } from "vitest"
import { Effect } from "effect"
import { keeperCommand } from "../src/programs/keeper.vibe"

describe("keeperCommand arguments", () => {
  it("refuses blank config and journal paths with usage", async () => {
    await expect(Effect.runPromise(keeperCommand(["--config", "   ", "--journal", "keeper.sqlite"]))).rejects.toThrow(/Use --config/)
    await expect(Effect.runPromise(keeperCommand(["--config", "operator.json", "--journal", ""]))).rejects.toThrow(/Use --config/)
  })

  it("refuses zero-width-only config and journal paths with usage", async () => {
    await expect(Effect.runPromise(keeperCommand(["--config", "operator.json", "--journal", "\u200B"]))).rejects.toThrow(/Use --config/)
    await expect(Effect.runPromise(keeperCommand(["--config", " \u2060 ", "--journal", "keeper.sqlite"]))).rejects.toThrow(/Use --config/)
  })
})
