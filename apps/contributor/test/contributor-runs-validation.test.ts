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

  it("rejects githubUrl text that only reads as github.com after URL cleanup", () => {
    for (const value of [
      "https://git\thub.com/o/r/pull/1",
      "https://github.com\t/o/r/pull/1",
      "https://github.com/o\nr/pull/1",
      "https://github.com\\o\\r\\pull\\1",
      "https://github\u3002com/o/r/pull/1",
      "https://github%2ecom/o/r/pull/1",
      "https://github.com/o r/pull/1",
      "https://github.com/o\u0001r",
    ]) {
      expect(validGithubUrl(value)).toBe(false);
    }
    expect(validGithubUrl("https://GITHUB.COM/o/r/pull/1")).toBe(true);
  });
});
