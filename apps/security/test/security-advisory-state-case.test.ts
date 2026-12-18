// spec/security/cases.md, "A claimed link settles against GitHub when its reporter or a maintainer checks the receipt"
import { describe, expect, it } from "vitest";
import { advisoryGithubLine } from "../src/client/advisoryState.ts";

describe("advisoryGithubLine", () => {
  it("reads a state with surrounding space or capitals as that state", () => {
    expect(advisoryGithubLine({ githubState: " Triage ", receiptState: " Duplicate ", maintainer: true })).toEqual({
      label: "Open, in triage",
      closeOnGithub: true,
    });
    expect(advisoryGithubLine({ githubState: "PUBLISHED", receiptState: "duplicate", maintainer: true })).toEqual({
      label: "Published",
      closeOnGithub: false,
    });
    expect(advisoryGithubLine({ githubState: " unknown ", receiptState: "duplicate", maintainer: true })).toBeNull();
  });
});
