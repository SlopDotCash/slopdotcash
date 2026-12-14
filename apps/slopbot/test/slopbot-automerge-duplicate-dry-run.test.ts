// spec/slopbot/readyLabel.md, "The pilot workflow merges only on Slop's own repository when switched on, into the registered integration branch, and never touches `.github/`"
import { describe, expect, it } from "vitest"
import { Effect } from "effect"
import { readyAutoMergeCommand } from "../src/programs/readyAutoMerge.vibe"

describe("readyAutoMergeCommand arguments", () => {
  it("refuses a repeated --dry-run with usage", async () => {
    await expect(Effect.runPromise(readyAutoMergeCommand(["--dry-run", "--dry-run"]))).resolves.toBe(2)
  })
})
