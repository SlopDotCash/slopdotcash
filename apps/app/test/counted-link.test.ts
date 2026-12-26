// spec/app/index.md, "A counted link forwards to its page and passes its source on"
import { expect, it } from "vitest";
import { countedLinkTarget } from "../src/worker/countedLink.ts";

it('A counted link forwards only a source the site keeps and a repository that can exist (spec/app/index.md, "A counted link forwards to its page and passes its source on")', () => {
  expect(countedLinkTarget("/list/SlopDotCash/slopdotcash", "")).toBe("https://slop.cash/projects/new?repo=SlopDotCash%2Fslopdotcash&src=list");
  expect(countedLinkTarget("/bet/partner-1/owner-name/repo.name_1", "")).toBe("https://slop.cash/projects/new?repo=owner-name%2Frepo.name_1&src=partner-1");
  expect(countedLinkTarget("/go/partner-1/projects", "?x=1")).toBe("https://slop.cash/projects?x=1&src=partner-1");
  expect(countedLinkTarget("/list/owner/.github", "")).toBe("https://slop.cash/projects/new?repo=owner%2F.github&src=list");

  for (const pathname of [
    "/go/-/projects",
    "/go/--partner/projects",
    "/bet/-/owner/repo",
    "/list/a_b/repo",
    "/list/-owner/repo",
    "/list/owner-/repo",
    "/list/own--er/repo",
    `/list/${"a".repeat(40)}/repo`,
    "/list/owner/.",
    "/list/owner/..",
  ]) {
    expect(countedLinkTarget(pathname, ""), pathname).toBeUndefined();
  }
});
