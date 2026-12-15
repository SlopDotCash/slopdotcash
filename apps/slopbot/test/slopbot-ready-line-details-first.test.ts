// spec/slopbot/readyLabel.md, "A ready pull request carries its ready line above the review details"
import { describe, expect, it } from "vitest";
import { withReadyLine } from "../src/ready/protectedPaths.ts";

describe("ready line placement", () => {
  it("puts the ready line before a details block that opens the body", () => {
    const body = "<details><summary>Review details</summary>\ndetails\n</details>";
    const line = "READY-LINE";
    const out = withReadyLine(body, line);
    expect(out.indexOf(line)).toBeGreaterThanOrEqual(0);
    expect(out.indexOf(line)).toBeLessThan(out.indexOf("<details>"));
    expect(out.startsWith("\n")).toBe(false);
  });
  it("still puts the ready line between the summary and the details", () => {
    const body = "Summary.\n\n<details><summary>Review details</summary>\ndetails\n</details>";
    const line = "READY-LINE";
    const out = withReadyLine(body, line);
    expect(out.indexOf(line)).toBeGreaterThan(out.indexOf("Summary."));
    expect(out.indexOf(line)).toBeLessThan(out.indexOf("<details>"));
  });
});
