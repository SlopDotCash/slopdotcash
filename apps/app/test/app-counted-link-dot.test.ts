import { describe, expect, it } from "vitest";
import { countedLinkTarget } from "../src/worker/countedLink.ts";

describe("counted link repository names", () => {
  it("names no repository for a dot-only owner or repo", () => {
    expect(countedLinkTarget("/list/../repo", "")).toBeUndefined();
    expect(countedLinkTarget("/list/owner/..", "")).toBeUndefined();
    expect(countedLinkTarget("/bet/list/./repo", "")).toBeUndefined();
    expect(countedLinkTarget("/list/owner/repo.js", "")).toContain("repo=owner%2Frepo.js");
  });
});
