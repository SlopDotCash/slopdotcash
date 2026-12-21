// spec/app/index.md, "A counted link forwards to its page and passes its source on"
import { describe, expect, it } from "vitest";
import { countedLinkTarget } from "../src/worker/countedLink.ts";

describe("counted link source", () => {
  it("does not redirect a channel that cannot be recorded as an arrival source", () => {
    expect(countedLinkTarget("/go/-abc/projects", "")).toBeUndefined();
    expect(countedLinkTarget("/bet/-abc/owner/repo", "")).toBeUndefined();
  });
  it("still forwards an ordinary channel as the source", () => {
    expect(countedLinkTarget("/go/abc/projects", "")).toBe("https://slop.cash/projects?src=abc");
  });
});
