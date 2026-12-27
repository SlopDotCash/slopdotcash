// spec/backend/projects.md, "pledgeWithinLimits: a founder pledge is whole basis points from 1 to 10000"
import { describe, expect, it } from "vitest";
import { projectTermsOf } from "../src/reads/registryTerms.ts";

const termsOf = (basisPoints: number) =>
  projectTermsOf({
    projects: [{
      id: "demo",
      repositories: [{ id: "alice/repo" }],
      reward: {
        kind: "external-prize-share",
        currency: null,
        chain: null,
        rewardStartAt: "2026-12-01T00:00:00.000Z",
        monthlyCapMinor: "0",
        feeBasisPoints: 1000,
        fundingState: "external-opportunity",
        externalOpportunity: {
          name: "Prize",
          advertisedAmountDisplay: "$1,000",
          deadlineAt: "2027-01-01T00:00:00.000Z",
          founderPledge: { githubId: "1002", basisPoints },
        },
      },
    }],
  } as never);

describe("registry founder pledge basis points", () => {
  it("carries no terms for a pledge outside whole basis points from 1 to 10000", () => {
    expect(termsOf(0)).toEqual([]);
    expect(termsOf(-500)).toEqual([]);
    expect(termsOf(10_001)).toEqual([]);
    expect(termsOf(12.5)).toEqual([]);
  });
  it("still carries terms for an ordinary whole-basis-point pledge", () => {
    const terms = termsOf(5000);
    expect(terms).toHaveLength(1);
    expect(terms[0]?.reward).toMatchObject({ kind: "external-prize-share", event: { pledgeBasisPoints: 5000 } });
    expect(termsOf(1)).toHaveLength(1);
    expect(termsOf(10_000)).toHaveLength(1);
  });
});
