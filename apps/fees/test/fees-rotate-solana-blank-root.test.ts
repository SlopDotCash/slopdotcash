// spec/fees/solanaRpcRotation.md, "A rotation starts only from protected manual main, the exact pinned active version and byte-identical fee source"
import { describe, expect, it } from "vitest"
import { Effect } from "effect"
import { rotateSolanaRpc } from "../src/programs/solanaRpcRotation.vibe"

describe("rotateSolanaRpc arguments", () => {
  it("refuses a blank root with usage", async () => {
    await expect(Effect.runPromise(rotateSolanaRpc(["   "]))).rejects.toThrow(/usage: rotate-solana-rpc/)
    await expect(Effect.runPromise(rotateSolanaRpc([""]))).rejects.toThrow(/usage: rotate-solana-rpc/)
  })
})
