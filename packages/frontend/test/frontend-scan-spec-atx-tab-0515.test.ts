import { describe, expect, it } from "vitest";
import { scanSpec } from "../../../vibestack/scan.ts";

describe("spec headings separated by a tab", () => {
  it("reads tab-separated story and rule headings as headings", () => {
    const kinds = scanSpec("##\tStory\n###\tRule\n## Space\n### Space rule").map((line) => line.kind);
    expect(kinds).toEqual(["story", "rule", "story", "rule"]);
  });
  it("still reads a heading with no separator as prose", () => {
    expect(scanSpec("##NoSpace\n#### Deep").map((line) => line.kind)).toEqual(["prose", "prose"]);
  });
});
