// spec/app/index.md, "A counted link forwards to its page and passes its source on"
import { describe, expect, it } from "vitest";
import { countedLinkTarget } from "../src/worker/countedLink.ts";

describe("countedLinkTarget", () => {
  it("forwards only a link that names an owner and a repository", () => {
    expect(countedLinkTarget("/list/SlopDotCash/slopdotcash", "")).toBe("https://slop.cash/projects/new?repo=SlopDotCash%2Fslopdotcash&src=list");
    expect(countedLinkTarget("/list/../..", "")).toBeUndefined();
    expect(countedLinkTarget("/list/-/-", "")).toBeUndefined();
    expect(countedLinkTarget("/bet/list/../..", "")).toBeUndefined();
  });
});
