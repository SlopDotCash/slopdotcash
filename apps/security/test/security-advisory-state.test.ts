// spec/security/cases.md, "A claimed link settles against GitHub when its reporter or a maintainer checks the receipt"
import { describe, expect, it } from "vitest";
import { advisoryGithubLine } from "../src/client/advisoryState.ts";

describe("advisoryGithubLine", () => {
  it("maps known GitHub advisory states and closeOnGithub correctly", () => {
    expect(advisoryGithubLine({ githubState: "triage", receiptState: "duplicate", maintainer: true })).toEqual({
      label: "Open, in triage",
      closeOnGithub: true,
    });
    expect(advisoryGithubLine({ githubState: "published", receiptState: "duplicate", maintainer: true })).toEqual({
      label: "Published",
      closeOnGithub: false,
    });
  });

  it("labels a withdrawn advisory instead of hiding its GitHub line", () => {
    expect(advisoryGithubLine({ githubState: "withdrawn", receiptState: "duplicate", maintainer: true })).toEqual({
      label: "Withdrawn",
      closeOnGithub: false,
    });
  });

  it("returns null for unknown states including Object.prototype property names", () => {
    expect(advisoryGithubLine({ githubState: "toString", receiptState: "duplicate", maintainer: true })).toBeNull();
    expect(advisoryGithubLine({ githubState: "constructor", receiptState: "rejected", maintainer: false })).toBeNull();
    expect(advisoryGithubLine({ githubState: "__proto__", receiptState: null, maintainer: false })).toBeNull();
    expect(advisoryGithubLine({ githubState: "", receiptState: null, maintainer: false })).toBeNull();
  });
});
