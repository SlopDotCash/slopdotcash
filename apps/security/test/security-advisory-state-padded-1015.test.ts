// spec/security/cases.md, "A claimed link settles against GitHub when its reporter or a maintainer checks the receipt"
import { describe, expect, it } from "vitest";
import { advisoryGithubLine } from "../src/client/advisoryState.ts";

describe("advisory state reading", () => {
  it("reads a padded advisory state as that state", () => {
    expect(advisoryGithubLine({ githubState: " triage ", receiptState: " duplicate ", maintainer: true })).toEqual({
      label: "Open, in triage",
      closeOnGithub: true,
    });
    expect(advisoryGithubLine({ githubState: " published ", receiptState: " duplicate ", maintainer: true })).toEqual({
      label: "Published",
      closeOnGithub: false,
    });
    expect(advisoryGithubLine({ githubState: " bogus ", receiptState: " duplicate ", maintainer: true })).toBeNull();
    expect(advisoryGithubLine({ githubState: " toString ", receiptState: null, maintainer: false })).toBeNull();
  });
});
