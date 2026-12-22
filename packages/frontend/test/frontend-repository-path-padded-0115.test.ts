// spec/backend/projects.md, "Creation and stored-application publication record a paused revision 1"
import { describe, expect, it } from "vitest";
import { immutableProposalTermsUrl, safeProposalHttpsUrl, validRepositoryPath } from "../src/flows/projects/proposal.ts";

describe("repository path recording spelling", () => {
  it("names a padded repository path the same as an ordinary one", () => {
    expect(validRepositoryPath(" owner/repo ")).toBe(true);
    expect(safeProposalHttpsUrl(" https://example.com/terms ")).toBe(true);
    expect(immutableProposalTermsUrl(" https://github.com/owner/repo/blob/abc123/TERMS.md ", " owner/repo ", " abc123 ")).toBe(true);
  });

  it("still names an ordinary repository path as before", () => {
    expect(validRepositoryPath("owner/repo")).toBe(true);
    expect(validRepositoryPath("not a path")).toBe(false);
    expect(safeProposalHttpsUrl("http://example.com/terms")).toBe(false);
    expect(immutableProposalTermsUrl("https://github.com/owner/repo/blob/abc123/TERMS.md", "owner/repo", "abc123")).toBe(true);
    expect(immutableProposalTermsUrl("https://github.com/other/repo/blob/abc123/TERMS.md", "owner/repo", "abc123")).toBe(false);
  });
});
