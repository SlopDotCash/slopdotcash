// spec/security/cases.md, "A claimed link settles against GitHub when its reporter or a maintainer checks the receipt"
import { describe, expect, it } from "vitest";
import { advisoryGithubLine } from "../src/client/advisoryState.ts";

describe("advisory github state reading", () => {
  it("reads a state recorded in capitals, padded, or with underscores", () => {
    expect(advisoryGithubLine({ githubState: " Triage ", receiptState: "out_of_scope", maintainer: true }))
      .toEqual({ label: "Open, in triage", closeOnGithub: true });
    expect(advisoryGithubLine({ githubState: "DRAFT", receiptState: " Duplicate ", maintainer: true }))
      .toEqual({ label: "Open, draft", closeOnGithub: true });
    expect(advisoryGithubLine({ githubState: "published", receiptState: "rejected", maintainer: true }))
      .toEqual({ label: "Published", closeOnGithub: false });
    expect(advisoryGithubLine({ githubState: "bogus", receiptState: "rejected", maintainer: true })).toBeNull();
  });
});
