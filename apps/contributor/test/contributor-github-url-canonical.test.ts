// spec/contributor/traceServer.md, "The run, its intents, reservation, objects and events are separate records"
import { describe, expect, it } from "vitest";
import { validGithubUrl } from "../src/runs/validation.ts";

describe("validGithubUrl", () => {
  it("refuses a GitHub URL spelled with a tab, newline or backslash the URL parser silently removes or rewrites", () => {
    for (const value of ["https://git\thub.com/owner/repo", "https://git\nhub.com/owner/repo", "https://github.com\\owner/repo", "https://github.com/owner\\repo", "https://%67ithub.com/owner/repo", "https://github%2ecom/owner/repo"]) {
      expect(validGithubUrl(value)).toBe(false);
    }
  });

  it("keeps an ordinary GitHub URL valid", () => {
    expect(validGithubUrl("https://github.com/owner/repo")).toBe(true);
    expect(validGithubUrl("https://example.com/owner/repo")).toBe(false);
    expect(validGithubUrl("https://user@github.com/owner/repo")).toBe(false);
  });
});
