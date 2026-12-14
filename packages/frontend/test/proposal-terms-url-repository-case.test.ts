// spec/backend/projects.md, "Creation and stored-application publication record a paused revision 1"
import { describe, expect, it } from "vitest";
import { immutableProposalTermsUrl } from "../src/flows/projects/proposal.ts";

describe("proposal terms link", () => {
  it('pins the repository whatever case its owner and name are written in (spec/backend/projects.md, "Creation and stored-application publication record a paused revision 1")', () => {
    const commit = "a".repeat(40);
    expect(immutableProposalTermsUrl(`https://github.com/slop/tool/blob/${commit}/TERMS.md`, "Slop/Tool", commit)).toBe(true);
    expect(immutableProposalTermsUrl(`https://github.com/SLOP/TOOL/blob/${commit.toUpperCase()}/docs/TERMS.md`, "slop/tool", commit)).toBe(true);
    expect(immutableProposalTermsUrl(`https://github.com/slop/other/blob/${commit}/TERMS.md`, "Slop/Tool", commit)).toBe(false);
    expect(immutableProposalTermsUrl(`https://github.com/slop/tool/blob/${"b".repeat(40)}/TERMS.md`, "Slop/Tool", commit)).toBe(false);
    expect(immutableProposalTermsUrl(`https://github.com/slop/tool/blob/${commit}/`, "Slop/Tool", commit)).toBe(false);
  });
});
