import { describe, expect, it } from "vitest";
import { scanSpec } from "../../scan.ts";

describe("scanSpec headings", () => {
  it("reads a tab after the hashes as a heading, like a space", () => {
    expect(scanSpec("##\tStory\n###\tRule\nprose").map((line) => line.kind)).toEqual(["story", "rule", "prose"]);
    expect(scanSpec("## Story\n### Rule").map((line) => line.kind)).toEqual(["story", "rule"]);
  });
});
