// spec/app/index.md, "A counted link forwards to its page and passes its source on"
import { describe, expect, test } from "vitest";
import { countedLinkTarget } from "../src/worker/countedLink.ts";

describe("counted link source", () => {
  test("a source the arrival record cannot keep is not a counted link", () => {
    expect(countedLinkTarget("/go/-channel/projects", "")).toBeUndefined();
    expect(countedLinkTarget("/bet/--/owner/repo", "")).toBeUndefined();
    expect(countedLinkTarget("/go/channel-1/projects", "")).toBe("https://slop.cash/projects?src=channel-1");
  });
});
