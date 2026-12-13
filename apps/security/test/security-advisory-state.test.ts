// spec/security/cases.md, "A claimed link settles against GitHub when its reporter or a maintainer checks the receipt"
import { describe, expect, it } from "vitest";
import { findingsLocationOf } from "../src/admission/summary.ts";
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

  it("returns null for unknown states including Object.prototype property names", () => {
    expect(advisoryGithubLine({ githubState: "toString", receiptState: "duplicate", maintainer: true })).toBeNull();
    expect(advisoryGithubLine({ githubState: "constructor", receiptState: "rejected", maintainer: false })).toBeNull();
    expect(advisoryGithubLine({ githubState: "__proto__", receiptState: null, maintainer: false })).toBeNull();
    expect(advisoryGithubLine({ githubState: "", receiptState: null, maintainer: false })).toBeNull();
  });
});

describe('findings location evidence paths (spec/security/admission.md, "The outcome and the per-assessment record are what enforcement reads")', () => {
  it("locates a finding whose evidence path is a scoped package path", () => {
    const scoped = { artifacts: [], findings: [{ evidence: "@scope/pkg/index.ts:12" }] } as never;
    const plus = { artifacts: [], findings: [{ evidence: "src/a+b.ts:3" }] } as never;
    const unreadable = { artifacts: [], findings: [{ evidence: "not a path" }] } as never;
    expect(findingsLocationOf(scoped)).toBe("repository");
    expect(findingsLocationOf(plus)).toBe("repository");
    expect(findingsLocationOf(unreadable)).toBe("unknown");
  });
});
