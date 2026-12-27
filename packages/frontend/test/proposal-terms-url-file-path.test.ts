import { describe, expect, test } from "vitest";
import { immutableProposalTermsUrl } from "../src/flows/projects/proposal.ts";

describe("immutableProposalTermsUrl", () => {
  test("a terms link names a file below the pinned commit, with no empty path segment", () => {
    const repository = "acme/widgets";
    const commit = "a".repeat(40);
    const root = `https://github.com/${repository}/blob/${commit}`;
    expect(immutableProposalTermsUrl(`${root}/TERMS.md`, repository, commit)).toBe(true);
    expect(immutableProposalTermsUrl(`${root}/docs/TERMS.md`, repository, commit)).toBe(true);
    expect(immutableProposalTermsUrl(`${root}/`, repository, commit)).toBe(false);
    expect(immutableProposalTermsUrl(`${root}//`, repository, commit)).toBe(false);
    expect(immutableProposalTermsUrl(`${root}//TERMS.md`, repository, commit)).toBe(false);
    expect(immutableProposalTermsUrl(`${root}/docs//TERMS.md`, repository, commit)).toBe(false);
    expect(immutableProposalTermsUrl(`${root}/docs/`, repository, commit)).toBe(false);
  });
});
