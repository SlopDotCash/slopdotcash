// spec/contributor/runEvidence.md, "The same local run resumes its own server record and bounded exact upload"
import { describe, expect, it } from "vitest";
import { validGithubUrl } from "../src/runs/validation.ts";

describe("valid GitHub URL", () => {
  it("refuses whitespace the URL parser would strip", () => {
    expect(validGithubUrl("https://git\thub.com/owner/repo")).toBe(false);
    expect(validGithubUrl("https://github.com/owner/re\npo")).toBe(false);
    expect(validGithubUrl("https://github.com/owner/repo ")).toBe(false);
  });
  it("still accepts a plain GitHub URL", () => {
    expect(validGithubUrl("https://github.com/owner/repo")).toBe(true);
    expect(validGithubUrl("https://example.com/owner/repo")).toBe(false);
  });
});
