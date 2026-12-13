// spec/contributor/runEvidence.md, "The same local run resumes its own server record and bounded exact upload"
import { describe, expect, it } from "vitest";
import { validGithubUrl, validRepository } from "../src/runs/validation.ts";

describe("runs validation repository and githubUrl guards", () => {
  it("rejects dot-segment traversal names in validRepository while keeping dotted repo names", () => {
    expect(validRepository("../..")).toBe(false);
    expect(validRepository("org/..")).toBe(false);
    expect(validRepository("org/.")).toBe(false);
    expect(validRepository("./repo")).toBe(false);
    expect(validRepository("../repo")).toBe(false);

    expect(validRepository("SlopDotCash/slopdotcash")).toBe(true);
    expect(validRepository("acme.org/widget.js")).toBe(true);
  });

  it("rejects userinfo and non-default ports in validGithubUrl while keeping standard HTTPS GitHub URLs", () => {
    expect(validGithubUrl("https://user:pass@github.com/SlopDotCash/slopdotcash/pull/1")).toBe(false);
    expect(validGithubUrl("https://token@github.com/SlopDotCash/slopdotcash/pull/1")).toBe(false);
    expect(validGithubUrl("https://@github.com/SlopDotCash/slopdotcash/pull/1")).toBe(false);
    expect(validGithubUrl("https://:@github.com/SlopDotCash/slopdotcash/pull/1")).toBe(false);
    expect(validGithubUrl("https://github.com:8443/SlopDotCash/slopdotcash/pull/1")).toBe(false);
    expect(validGithubUrl("http://github.com/SlopDotCash/slopdotcash/pull/1")).toBe(false);

    expect(validGithubUrl("https://github.com/SlopDotCash/slopdotcash/pull/1")).toBe(true);
    expect(validGithubUrl("https://github.com:443/SlopDotCash/slopdotcash/pull/1")).toBe(true);
    expect(validGithubUrl("https://github.com/SlopDotCash/slopdotcash/blob/develop/@scope/file.ts")).toBe(true);
  });

  it("rejects githubUrl text whose https:// is not followed at once by the host", () => {
    for (const value of ["https:github.com/o/r/pull/1", "https:/github.com/o/r/pull/1", "https:///github.com/o/r/pull/1", "https:\\\\github.com/o/r/pull/1", "https://\\github.com/o/r/pull/1", " https://github.com/o/r/pull/1"]) {
      expect(validGithubUrl(value)).toBe(false);
    }
    expect(validGithubUrl("HTTPS://github.com/o/r/pull/1")).toBe(true);
  });

  it('rejects githubUrl spellings the URL parser would silently rewrite (spec/contributor/runEvidence.md, "The same local run resumes its own server record and bounded exact upload")', () => {
    for (const value of ["https://github.com\\owner\\repo", "https://github.com/owner/repo ", "https://github.com/owner/re\tpo", "https://github.com/owner/repo\n", "https://github.com/owner/repo\u0001", "https://github.com/ow\u0001ner/repo", "https://github\u3002com/owner/repo", "https://%67ithub.com/owner/repo", "https://github.com/owner/../owner/repo", "https://github.com/owner/%2e%2e/owner/repo", "https://github.com/./owner/repo"]) {
      expect(validGithubUrl(value)).toBe(false);
    }
    expect(validGithubUrl("https://github.com/owner/repo")).toBe(true);
    expect(validGithubUrl("https://github.com:443/owner/repo")).toBe(true);
  });
});
