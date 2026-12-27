// spec/frontend/presentation.md, "Story: Complete project setup with explicit independent readiness"
import { describe, expect, it } from "vitest";
import { boundedText } from "../src/flows/projects/proposal.ts";

describe("bounded proposal text", () => {
  it("counts characters, not UTF-16 code units", () => {
    expect(boundedText("\u{1f600}".repeat(10), 1, 10)).toBe(true);
    expect(boundedText("\u{1f600}".repeat(11), 1, 10)).toBe(false);
    expect(boundedText("\u{1f600}".repeat(120), 8, 120)).toBe(true);
    expect(boundedText("hello", 1, 10)).toBe(true);
    expect(boundedText("  hello  ", 1, 5)).toBe(true);
  });
});
