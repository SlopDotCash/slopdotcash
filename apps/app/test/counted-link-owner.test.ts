// spec/app/index.md, "A counted link forwards to its page and passes its source on"
import { describe, expect, test } from "vitest";
import { countedLinkTarget } from "../src/worker/countedLink.ts";

describe("counted link repository shape", () => {
  test("an owner GitHub cannot have falls through instead of prefilling the form (spec/app/index.md, \"A counted link forwards to its page and passes its source on\")", () => {
    for (const path of ["/list/my_org/repo", "/list/my.org/repo", "/list/-owner/repo", "/list/owner-/repo", "/list/ow--ner/repo", "/bet/partner/my_org/repo", "/list/owner/.."]) {
      expect(countedLinkTarget(path, "")).toBeUndefined();
    }
    expect(countedLinkTarget("/list/my-org/my.repo", "")).toBe("https://slop.cash/projects/new?repo=my-org%2Fmy.repo&src=list");
    expect(countedLinkTarget("/bet/partner/my-org/repo", "")).toBe("https://slop.cash/projects/new?repo=my-org%2Frepo&src=partner");
  });
});
