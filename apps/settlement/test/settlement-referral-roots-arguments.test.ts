// spec/settlement/referralWatch.md, "The watcher holds no key, runs apart from the poster, and an unavailable or oversized source fails the run explicitly"
import { describe, expect, it } from "vitest"
import { Effect } from "effect"
import { referralRoots } from "../src/programs/referralRoots.vibe"

describe("referralRoots arguments", () => {
  it("refuses blank or padded values and repeated options with usage", async () => {
    await expect(Effect.runPromise(referralRoots(["--config", "   "]))).rejects.toThrow(/usage: referral-roots/)
    await expect(Effect.runPromise(referralRoots(["--origin", "https://slop.cash", "--origin", "https://example.com"]))).rejects.toThrow(/usage: referral-roots/)
    await expect(Effect.runPromise(referralRoots(["--config", "--origin"]))).rejects.toThrow(/usage: referral-roots/)
    await expect(Effect.runPromise(referralRoots(["--config", " apps/settlement/wrangler/referralAccrual.production.jsonc "]))).rejects.toThrow(/usage: referral-roots/)
    await expect(Effect.runPromise(referralRoots(["--origin", " https://slop.cash "]))).rejects.toThrow(/usage: referral-roots/)
  })
})
