import { describe, expect, it } from "vitest";
import { failedReply, startedEvidence, type ScannerProfile } from "../src/scanner/providers/review.ts";
describe("scanner review accounting", () => {
  it("a fractional usage count still accounts the reply", () => {
    const profile: ScannerProfile = { reviewer: "opus", transport: "anthropic-messages", model: "claude-sonnet-5.5", maxOutputTokens: 4096, rateCard: { uncachedInputNanoUsdPerToken: "10", cachedInputNanoUsdPerToken: "20", cacheCreationNanoUsdPerToken: "30", outputNanoUsdPerToken: "40" } };
    const evidence = startedEvidence({ profile, inputSha256: "00", runId: "run", synthesis: false, gaps: [] });
    const failed = failedReply(evidence, profile, { model: profile.model, usage: { input: 1.5, output: -2, cacheRead: Number.NaN, cacheWrite: 3 }, responseId: "id", responseSha256: "11" }, "network");
    expect(failed.usage).toEqual({ uncachedInput: 1, cachedInput: 0, cacheCreation: 3, output: 0 });
    expect(failed.cost?.nanoUsd).toBe("100");
    expect(failed.failure).toBe("network");
  });
});
