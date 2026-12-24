// spec/app/index.md, "A counted link forwards to its page and passes its source on"
import { describe, expect, it } from "vitest";
import { countedLinkTarget } from "../src/worker/countedLink.ts";

describe("counted link source", () => {
  it(`a source the arrival recorder cannot keep does not forward (spec/app/index.md, "A counted link forwards to its page and passes its source on")`, () => {
    expect(countedLinkTarget("/go/---/projects", "")).toBeUndefined();
    expect(countedLinkTarget("/go/-launch/projects", "")).toBeUndefined();
    expect(countedLinkTarget("/bet/---/elizaOS/eliza", "")).toBeUndefined();
    expect(countedLinkTarget("/go/launch-1/projects", "")).toBe("https://slop.cash/projects?src=launch-1");
    expect(countedLinkTarget("/bet/launch-1/elizaOS/eliza", "")).toBe(
      "https://slop.cash/projects/new?repo=elizaOS%2Feliza&src=launch-1",
    );
  });
});
