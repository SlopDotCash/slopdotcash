// spec/app/index.md, "A counted link forwards to its page and passes its source on"
import { describe, expect, test } from "vitest";
import { countedLinkTarget } from "../src/worker/countedLink.ts";

describe("counted link source", () => {
  test("a source the arrival record keeps is passed on", () => {
    expect(countedLinkTarget("/go/channel/projects", "")).toBe("https://slop.cash/projects?src=channel");
    expect(countedLinkTarget("/bet/channel/owner/repo", "")).toBe(
      "https://slop.cash/projects/new?repo=owner%2Frepo&src=channel",
    );
  });

  test("a hyphen-led source is not a counted link", () => {
    expect(countedLinkTarget("/go/-channel/projects", "")).toBeUndefined();
    expect(countedLinkTarget("/go/-/projects", "")).toBeUndefined();
    expect(countedLinkTarget("/bet/-channel/owner/repo", "")).toBeUndefined();
  });
});
