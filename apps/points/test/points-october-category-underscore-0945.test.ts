import { describe, expect, it } from "vitest";
import { octoberAcceptedWork } from "../src/rewardWeights/octoberProjection.ts";

const node = (user: number) => Buffer.from(`04:User${user}`).toString("base64");
const row = (key: string, user: number, category: string, amount: number) => ({
  id: key,
  previous: null,
  recordedAt: "2026-10-15T00:00:00.000Z",
  sourceDigest: "0".repeat(64),
  sourceRule: "slop-score-v2",
  award: {
    key,
    actor: { id: node(user), login: `user${user}` },
    projectId: "eliza",
    category,
    amount,
    occurredAt: "2026-10-15T00:00:00.000Z",
    sourceId: `PR_${key}`,
    sourceUrl: "",
    workUnitId: `wu_${key}`,
    provisional: true,
  },
});

describe("an October award category recorded with underscores", () => {
  it("still reads as its category", () => {
    const journal = {
      schemaVersion: "1",
      ruleVersion: "slop-points-v1",
      generatedAt: "2026-11-15T00:00:00.000Z",
      coverage: [],
      revisions: [
        row("merged", 42, "merged_pull_request", 30),
        row("paid", 42, "payout_received", 50),
        row("ordinary", 43, "merged-pull-request", 10),
      ],
    };
    const result = octoberAcceptedWork(journal as never, "eliza", "2026-10-10T00:00:00.000Z", () => undefined);
    expect(result.weights.get("42")?.acceptedWorkPoints).toBe(30);
    expect(result.weights.get("43")?.acceptedWorkPoints).toBe(10);
    expect(result.winningMergedPulls).toHaveLength(2);
  });
});
