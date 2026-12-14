// spec/slopbot/readyLabel.md, "The pilot workflow merges only on Slop's own repository when switched on, into the registered integration branch, and never touches `.github/`"
import { assert, describe, it } from "@effect/vitest";
import { parseLabelledPullNumbers } from "../src/ready/autoMergeRules.ts";

const citation = "spec/slopbot/readyLabel.md, \"The pilot workflow merges only on Slop's own repository when switched on, into the registered integration branch, and never touches `.github/`\"";

describe("parseLabelledPullNumbers", () => {
  it(`lists a labelled pull request once when it is named twice (${citation})`, () => {
    assert.deepStrictEqual(
      parseLabelledPullNumbers([
        { number: 12, pull_request: {} },
        { number: 7, pull_request: {} },
        { number: 12, pull_request: {} },
        { number: 9, pull_request: null },
      ]),
      { ok: true, value: [7, 12] },
    );
  });
});
