// spec/points/evaluations.md, "Identity, source, work, content and reviewer-per-PR are each awarded once"
import { describe, expect, it } from "vitest";
import { externalUrlProblem } from "../src/client/snapshot/external.vibe";


describe("externalUrlProblem web host labels", () => {
  it("refuses a web URL whose host has an empty or malformed DNS label", () => {
    for (const url of [
      "https://.example.com/work",
      "https://example..com/work",
      "https://-example.com/work",
      "https://example-.com/work",
      "https://exa_mple.com/work",
    ]) {
      expect(externalUrlProblem(url, "web", "source.url")).toBe("source.url must be a plain https URL");
    }
  });

  it("still accepts a canonical web URL and the platform forms", () => {
    expect(externalUrlProblem("https://example.com/work", "web", "source.url")).toBeUndefined();
    expect(externalUrlProblem("https://sub-domain.example-site.com/work", "web", "source.url")).toBeUndefined();
    expect(externalUrlProblem("https://x.com/handle/status/123", "x", "source.url")).toBeUndefined();
  });
});
