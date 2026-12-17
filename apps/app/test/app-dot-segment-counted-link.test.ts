import { describe, expect, it } from "vitest";
import { countedLinkTarget } from "../src/worker/countedLink.ts";
describe("dot segment counted link", () => {
  it("a dot segment names no counted repository", () => {
    expect(countedLinkTarget("/list/../repo", "")).toBeUndefined();
    expect(countedLinkTarget("/list/owner/..", "")).toBeUndefined();
    expect(countedLinkTarget("/bet/list/./repo", "")).toBeUndefined();
    expect(countedLinkTarget("/list/owner/repo", "")).toContain("repo=owner%2Frepo");
  });
});
