// spec/app/index.md, "A counted link forwards to its page and passes its source on"
import { describe, expect, it } from "vitest";
import { countedLinkTarget } from "../src/worker/countedLink.ts";

describe("counted link repository names", () => {
  it("forwards a valid owner and repository", () => {
    expect(countedLinkTarget("/list/octocat/hello-world", "")).toBe("https://slop.cash/projects/new?repo=octocat%2Fhello-world&src=list");
  });

  it("does not forward a name GitHub cannot have", () => {
    for (const path of ["/list/../..", "/list/./.", "/list/-octocat/hello-world", "/list/octocat-/hello-world", "/bet/list/../.."]) {
      expect(countedLinkTarget(path, "")).toBeUndefined();
    }
  });
});
