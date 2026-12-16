import { describe, expect, it } from "vitest";
import { parseLabelledPullNumbers } from "../src/ready/autoMergeRules.ts";

describe("labelled pull duplicates", () => {
  it("counts a labelled pull listed twice once", () => {
    expect(parseLabelledPullNumbers([
      { number: 3, pull_request: {} },
      { number: 3, pull_request: {} },
      { number: 1, pull_request: {} },
      { number: 2 },
    ])).toEqual({ ok: true, value: [1, 3] });
  });
});
