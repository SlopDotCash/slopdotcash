// spec/settlement/vaultSnapshots.md, "Only a reviewed registry binding can obtain totals"
import { describe, expect, it } from "vitest"
import { Effect } from "effect"
import { deploymentsCommand } from "../src/programs/deployments.vibe"

describe("deploymentsCommand arguments", () => {
  it("refuses a blank registry, a flag-like value and a repeated --security-bounty", async () => {
    await expect(Effect.runPromise(deploymentsCommand(["mainnet", "--registry", "   "]))).rejects.toThrow(/usage: deployments/)
    await expect(Effect.runPromise(deploymentsCommand(["mainnet", "--registry", "--network"]))).rejects.toThrow(/usage: deployments/)
    await expect(Effect.runPromise(deploymentsCommand(["mainnet", "--registry", "snapshot.json", "--security-bounty", "--security-bounty"]))).rejects.toThrow(/usage: deployments/)
    await expect(Effect.runPromise(deploymentsCommand(["attesters", "mainnet", "--registry", ""]))).rejects.toThrow(/usage: deployments/)
    await expect(Effect.runPromise(deploymentsCommand(["attesters", "mainnet", "--registry", "--security-bounty"]))).rejects.toThrow(/usage: deployments/)
  })
})
