// spec/app/index.md, "A counted link forwards to its page and passes its source on"
import { describe, expect, it } from "vitest";
import { countedLinkTarget } from "../src/worker/countedLink.ts";

describe("counted link source", () => {
  it("only forwards a source the arrival record can keep", () => {
    expect(countedLinkTarget("/go/twitter/projects", "")).toBe("https://slop.cash/projects?src=twitter");
    expect(countedLinkTarget("/go/-twitter/projects", "")).toBeUndefined();
    expect(countedLinkTarget("/go/--/projects", "")).toBeUndefined();
    expect(countedLinkTarget("/bet/-twitter/owner/repo", "")).toBeUndefined();
  });
});
