// spec/fees/solanaRpcRotation.md, "A rotation starts only from protected manual main, the exact pinned active version and byte-identical fee source"
import { describe, expect, it } from "vitest"
import { Effect } from "effect"
import { qualifySolanaRpcPair } from "../src/programs/solanaRpcPair.vibe"

describe("qualifySolanaRpcPair arguments", () => {
  it("refuses a blank directory and extra arguments with usage", async () => {
    await expect(Effect.runPromise(qualifySolanaRpcPair(["   "]))).rejects.toMatchObject({ issue: "usage: qualify-solana-rpc-pair <directory>" })
    await expect(Effect.runPromise(qualifySolanaRpcPair(["records", "extra"]))).rejects.toMatchObject({ issue: "usage: qualify-solana-rpc-pair <directory>" })
  })
})
