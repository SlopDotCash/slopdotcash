import { describe, expect, it } from "vitest";
import { advisoryGithubLine } from "../src/client/advisoryState.ts";
describe("advisory github line spelling", () => {
  it("state and receipt spellings read in any case with surrounding space", () => {
    expect(advisoryGithubLine({ githubState: " Triage ", receiptState: " Duplicate ", maintainer: true })).toEqual({
      label: "Open, in triage",
      closeOnGithub: true,
    });
    expect(advisoryGithubLine({ githubState: "published", receiptState: "duplicate", maintainer: true })?.closeOnGithub).toBe(false);
    expect(advisoryGithubLine({ githubState: "unknown", receiptState: null, maintainer: false })).toBeNull();
  });
});
