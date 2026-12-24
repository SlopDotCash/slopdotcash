import { describe, expect, it } from "vitest";
import { immutableProposalTermsUrl } from "../src/flows/projects/proposal.ts";

const commit = "a".repeat(40);

describe("immutable proposal terms URL", () => {
  it("accepts the same repository and commit written in another case", () => {
    expect(
      immutableProposalTermsUrl(
        `https://github.com/Slop/Tool/blob/${"A".repeat(40)}/TERMS.md`,
        "slop/tool",
        commit,
      ),
    ).toBe(true);
    expect(
      immutableProposalTermsUrl(
        `https://github.com/slop/tool/blob/${commit}/TERMS.md`,
        "slop/tool",
        commit,
      ),
    ).toBe(true);
  });

  it("still rejects another repository or a longer commit prefix", () => {
    expect(
      immutableProposalTermsUrl(
        `https://github.com/slop/other/blob/${commit}/TERMS.md`,
        "slop/tool",
        commit,
      ),
    ).toBe(false);
    expect(
      immutableProposalTermsUrl(
        `https://github.com/slop/tool/blob/${commit}b/TERMS.md`,
        "slop/tool",
        commit,
      ),
    ).toBe(false);
    expect(
      immutableProposalTermsUrl(
        `https://github.com/slop/tool/blob/${commit}/`,
        "slop/tool",
        commit,
      ),
    ).toBe(false);
  });
});
