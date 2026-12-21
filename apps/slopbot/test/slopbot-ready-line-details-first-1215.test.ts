import { describe, expect, it } from "vitest";
import { withReadyLine } from "../src/ready/protectedPaths.ts";

const line = "<!-- slopbot:ready --> **Labelled `slopbot:ready`** at `abc1234`.";
const details = "<details><summary>Review details</summary>\nfindings\n</details>";

describe("withReadyLine", () => {
  it("puts the ready line before review details that open the comment", () => {
    const body = withReadyLine(details, line);
    expect(body.startsWith(line)).toBe(true);
    expect(body.indexOf(line)).toBeLessThan(body.indexOf("<details>"));
  });

  it("still puts the ready line after the review text and before its details", () => {
    const body = withReadyLine(`No finding.\n\n${details}`, line);
    expect(body.indexOf("No finding.")).toBeLessThan(body.indexOf(line));
    expect(body.indexOf(line)).toBeLessThan(body.indexOf("<details>"));
  });
});
