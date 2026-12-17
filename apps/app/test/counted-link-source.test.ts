// spec/app/index.md, "A counted link forwards to its page and passes its source on"
import { describe, expect, test } from "vitest";
import { countedLinkTarget } from "../src/worker/countedLink.ts";

describe("counted link source", () => {
  test.each([
    ["/go/x/page", "https://slop.cash/page?src=x"],
    ["/go/a-1/page", "https://slop.cash/page?src=a-1"],
    ["/bet/x/owner/repo", "https://slop.cash/projects/new?repo=owner%2Frepo&src=x"],
  ])('A counted link passes a source the arrival record can keep for %s (spec/app/index.md, "A counted link forwards to its page and passes its source on")', (pathname, expected) => {
    expect(countedLinkTarget(pathname, "")).toBe(expected);
  });

  test.each(["/go/-x/page", "/go/--/page", "/bet/-x/owner/repo"])(
    'A counted link names no source the arrival record would drop for %s (spec/app/index.md, "A counted link forwards to its page and passes its source on")',
    (pathname) => {
      expect(countedLinkTarget(pathname, "")).toBeUndefined();
    },
  );
});
