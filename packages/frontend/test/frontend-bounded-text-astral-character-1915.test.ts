import { describe, expect, it } from "vitest";
import { boundedText } from "../src/flows/projects/proposal.ts";

describe("boundedText", () => {
  it("counts an astral character as one character", () => {
    expect(boundedText("\u{1F600}".repeat(120), 8, 120)).toBe(true);
  });
  it("still bounds ordinary text", () => {
    expect(boundedText("hello world", 8, 120)).toBe(true);
    expect(boundedText("short", 8, 120)).toBe(false);
  });
});
