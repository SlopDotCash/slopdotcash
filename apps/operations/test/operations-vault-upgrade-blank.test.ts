// spec/operations/upgradeVerification.md, "Story: Plan the upgrade of the live vaults for the owner to sign, and verify each vault afterwards"
import { describe, expect, it } from "vitest"
import { Effect } from "effect"
import { upgrade } from "../src/qualification/escrow/vaultUpgrade.vibe"

describe("upgrade arguments", () => {
  it("refuses blank input, funding or output paths with usage", async () => {
    const access = { urls: [], registry: [] } as never
    await expect(Effect.runPromise(upgrade(["plan", " ", "funding.json", "out.json"], access))).rejects.toThrow(/usage:/)
    await expect(Effect.runPromise(upgrade(["verify", "plan.json", "funding.json", "  "], access))).rejects.toThrow(/usage:/)
  })
})
