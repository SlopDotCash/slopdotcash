// spec/operations/rpcRotationRun.md, "Story: A rotation run changes one endpoint and never counts as a release"
import { describe, expect, it } from "vitest"
import { Effect } from "effect"
import { rpc } from "../src/release/rpc/command.vibe"

describe("rpc arguments", () => {
  it("refuses a blank inherit root with usage", async () => {
    await expect(Effect.runPromise(rpc(["inherit", "   "]))).rejects.toThrow(/usage: rpc inherit/)
    await expect(Effect.runPromise(rpc(["inherit", ""]))).rejects.toThrow(/usage: rpc inherit/)
  })
})
