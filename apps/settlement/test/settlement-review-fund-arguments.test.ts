// spec/settlement/reviewFund.md, "Story: Pay a flat fee for each qualifying review decision"
import { describe, expect, it } from "vitest"
import { Effect } from "effect"
import { settleReviewFundsWithReader } from "../src/programs/settleReviewFunds.vibe"

describe("settleReviewFunds arguments", () => {
  it("refuses a flag-like fund id with usage", async () => {
    await expect(Effect.runPromise(settleReviewFundsWithReader(["--fund", "--cycle", "2026-11"]))).rejects.toThrow(/usage: settle-review-funds/)
    await expect(Effect.runPromise(settleReviewFundsWithReader(["--cycle", "--fund"]))).rejects.toThrow(/cycle must be YYYY-MM/)
    await expect(Effect.runPromise(settleReviewFundsWithReader(["--fund", "-cycle", "2026-11"]))).rejects.toThrow(/usage: settle-review-funds/)
    await expect(Effect.runPromise(settleReviewFundsWithReader(["--fund", "-"]))).rejects.toThrow(/usage: settle-review-funds/)
  })
})
