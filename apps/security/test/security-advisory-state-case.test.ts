// spec/security/cases.md, "A claimed link settles against GitHub when its reporter or a maintainer checks the receipt"
import { describe, expect, it } from "vitest";
import { advisoryGithubLine } from "../src/client/advisoryState.ts";

describe("advisoryGithubLine state case", () => {
  it("reads the GitHub and receipt states in any case", () => {
    expect(advisoryGithubLine({ githubState: "Triage", receiptState: "duplicate", maintainer: true })).toEqual({
      label: "Open, in triage",
      closeOnGithub: true,
    });
    expect(advisoryGithubLine({ githubState: "TRIAGE", receiptState: "Duplicate", maintainer: true })).toEqual({
      label: "Open, in triage",
      closeOnGithub: true,
    });
    expect(advisoryGithubLine({ githubState: "Published", receiptState: "REJECTED", maintainer: true })).toEqual({
      label: "Published",
      closeOnGithub: false,
    });
    expect(advisoryGithubLine({ githubState: "Draft", receiptState: "Out-Of-Scope", maintainer: false })).toEqual({
      label: "Open, draft",
      closeOnGithub: false,
    });
  });

  it("still returns null for an unknown state in any case", () => {
    expect(advisoryGithubLine({ githubState: "Withdrawn", receiptState: "duplicate", maintainer: true })).toBeNull();
    expect(advisoryGithubLine({ githubState: null, receiptState: "duplicate", maintainer: true })).toBeNull();
  });
});
