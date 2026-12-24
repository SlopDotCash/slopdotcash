// spec/app/index.md, "A counted link forwards to its page and passes its source on"
import { describe, expect, it } from "vitest";
import { countedLinkTarget } from "../src/worker/countedLink.ts";

describe("a counted link channel written in uppercase", () => {
  it("still forwards and records its source lowercase", () => {
    expect(countedLinkTarget("/go/Twitter/projects", "")).toBe("https://slop.cash/projects?src=twitter");
    expect(countedLinkTarget("/bet/Newsletter/Owner/Repo", "")).toBe("https://slop.cash/projects/new?repo=Owner%2FRepo&src=newsletter");
  });

  it("still forwards a lowercase channel and leaves other paths alone", () => {
    expect(countedLinkTarget("/go/twitter/projects", "")).toBe("https://slop.cash/projects?src=twitter");
    expect(countedLinkTarget("/projects", "")).toBeUndefined();
  });
});
