// spec/slopbot/readyLabel.md, "A changed file is protected when it is deleted, on a default or owner path, or has no text diff"
import { describe, expect, it } from "vitest";
import { withReadyLine } from "../src/ready/protectedPaths.ts";

const line = "<!-- slopbot:ready --> **Not labelled `slopbot:ready`** at `abc1234`: a draft.";
const details = "<details><summary>Review details</summary>\nNo finding.\n</details>";

describe("withReadyLine review details opening the comment", () => {
  it("places the ready line before details that open the body", () => {
    expect(withReadyLine(details, line)).toBe(`\n${line}\n\n${details}`);
  });

  it("keeps the line before later details and at the end without details", () => {
    expect(withReadyLine(`Review.\n\n${details}`, line)).toBe(`Review.\n\n${line}\n\n${details}`);
    expect(withReadyLine("Review.", line)).toBe(`Review.\n\n${line}\n`);
    expect(withReadyLine(details, null)).toBe(details);
  });
});
