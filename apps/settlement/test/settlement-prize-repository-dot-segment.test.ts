// spec/settlement/prizePots.md, "Story: Create a prize pot"
import { describe, expect, it } from "vitest";
import { prizeTokensOf } from "../src/kernels/prizeTokens.ts";
import { type PrizeDraft, prizeDraftProblem } from "../src/prizes/record.ts";

const token = prizeTokensOf("base-mainnet")[0]!;
const now = 1_800_000_000;
const draft = (repositories: readonly string[]): PrizeDraft => ({
  title: "A prize pot",
  description: "A prize pot for accepted work in these repositories.",
  repositories,
  network: "base-mainnet",
  rule: "split",
  token: token.address,
  statedAmount: (100n * 10n ** BigInt(token.decimals)).toString(),
  windowStart: now,
  windowEnd: now + 30 * 86_400,
  payoutDays: 14,
  excludedLogins: [],
});

describe("prizeDraftProblem", () => {
  it("refuses a repository naming a dot segment", () => {
    for (const name of ["../..", "./repo", "owner/..", "./."]) {
      expect(prizeDraftProblem(draft([name]), now)).toBe("repositories");
    }
  });

  it("keeps an ordinary repository", () => {
    expect(prizeDraftProblem(draft(["owner/repo"]), now)).toBeNull();
    expect(prizeDraftProblem(draft(["owner/repo.js"]), now)).toBeNull();
  });
});
