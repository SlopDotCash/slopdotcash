// spec/app/index.md, "A counted link forwards to its page and passes its source on"
import { describe, expect, test } from "vitest";
import { countedLinkTarget } from "../src/worker/countedLink.ts";

describe("counted link owner length", () => {
  test("an owner longer than any GitHub account name does not forward to the project form", () => {
    const longest = "a".repeat(39);
    expect(countedLinkTarget(`/list/${longest}/repo`, "")).toBe(`https://slop.cash/projects/new?repo=${longest}%2Frepo&src=list`);
    expect(countedLinkTarget(`/bet/partner/${longest}/repo`, "")).toBe(`https://slop.cash/projects/new?repo=${longest}%2Frepo&src=partner`);
    expect(countedLinkTarget(`/list/${"a".repeat(40)}/repo`, "")).toBeUndefined();
    expect(countedLinkTarget(`/bet/partner/${"a".repeat(100)}/repo`, "")).toBeUndefined();
    expect(countedLinkTarget(`/list/owner/${"r".repeat(100)}`, "")).toBe(`https://slop.cash/projects/new?repo=owner%2F${"r".repeat(100)}&src=list`);
  });

  test("an owner no GitHub account can have does not forward to the project form", () => {
    for (const owner of ["a_b", "-a", "a-", "a--b", ".a", "a.", ".."]) {
      expect(countedLinkTarget(`/list/${owner}/repo`, "")).toBeUndefined();
      expect(countedLinkTarget(`/bet/partner/${owner}/repo`, "")).toBeUndefined();
    }
    expect(countedLinkTarget("/list/valid-name/repo_name.js", "")).toBe("https://slop.cash/projects/new?repo=valid-name%2Frepo_name.js&src=list");
    expect(countedLinkTarget("/bet/partner/valid-name/repo_name.js", "")).toBe("https://slop.cash/projects/new?repo=valid-name%2Frepo_name.js&src=partner");
  });
});
