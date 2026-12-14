// spec/backend/projects.md, "Creation and stored-application publication record a paused revision 1"
import { describe, expect, it } from "vitest";
import { immutableProposalTermsUrl } from "../src/flows/projects/proposal.ts";

const commit = "0123456789abcdef0123456789abcdef01234567";

describe("immutableProposalTermsUrl repository casing", () => {
  it("accepts a terms URL whose repository casing differs from the proposal", () => {
    expect(immutableProposalTermsUrl(`https://github.com/Acme/Widget/blob/${commit}/TERMS.md`, "acme/widget", commit)).toBe(true);
    expect(immutableProposalTermsUrl(`https://github.com/acme/widget/blob/${commit.toUpperCase()}/TERMS.md`, "Acme/Widget", commit)).toBe(true);
  });

  it("still refuses another repository, a branch ref, and a bare blob directory", () => {
    expect(immutableProposalTermsUrl(`https://github.com/acme/other/blob/${commit}/TERMS.md`, "acme/widget", commit)).toBe(false);
    expect(immutableProposalTermsUrl("https://github.com/acme/widget/blob/main/TERMS.md", "acme/widget", commit)).toBe(false);
    expect(immutableProposalTermsUrl(`https://github.com/acme/widget/blob/${commit}/`, "acme/widget", commit)).toBe(false);
  });
});
