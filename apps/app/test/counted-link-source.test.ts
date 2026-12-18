// spec/app/index.md, "A counted link forwards to its page and passes its source on"
import { describe, expect, it } from "vitest";
import { countedLinkTarget } from "../src/worker/countedLink.ts";

describe("counted link source", () => {
  it("does not pass on a source the arrival recorder would refuse", () => {
    expect(countedLinkTarget("/go/-x/projects", "")).toBeUndefined();
    expect(countedLinkTarget("/bet/-x/acme/tool", "")).toBeUndefined();
  });

  it("still forwards a source the arrival recorder accepts", () => {
    expect(countedLinkTarget("/go/x-1/projects", "")).toBe("https://slop.cash/projects?src=x-1");
    expect(countedLinkTarget("/bet/x-1/acme/tool", "")).toBe("https://slop.cash/projects/new?repo=acme%2Ftool&src=x-1");
    expect(countedLinkTarget("/list/acme/tool", "")).toBe("https://slop.cash/projects/new?repo=acme%2Ftool&src=list");
  });
});
