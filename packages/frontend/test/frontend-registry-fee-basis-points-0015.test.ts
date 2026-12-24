// spec/frontend/registry.md, "A page that acts on a project manifest needs a current registry and other pages show the last good registry labelled stale"
import { describe, expect, it } from "vitest";
import { projectTermsOf } from "../src/reads/registryTerms.ts";

const termsOf = (feeBasisPoints: number) =>
  projectTermsOf({
    projects: [{
      id: "demo",
      repositories: [{ id: "alice/repo" }],
      reward: {
        kind: "monthly-pool",
        currency: "USDC",
        chain: "base",
        rewardStartAt: "2026-12-01T00:00:00.000Z",
        monthlyCapMinor: "1000000",
        feeBasisPoints,
        fundingState: "committed",
      },
    }],
  } as never);

describe("registry fee basis points", () => {
  it("carries no terms for a fee that is not whole basis points within 0 to 10000", () => {
    expect(termsOf(12.5)).toEqual([]);
    expect(termsOf(-1)).toEqual([]);
    expect(termsOf(10_001)).toEqual([]);
  });
  it("still carries terms for an ordinary whole-basis-point fee", () => {
    const terms = termsOf(200);
    expect(terms).toHaveLength(1);
    expect(terms[0]?.reward).toMatchObject({ kind: "monthly-pool", feeBasisPoints: 200 });
  });
});
