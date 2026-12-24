import { describe, expect, it } from "vitest";
import { evidenceFound, ruleQuoted } from "../src/review/grounding.ts";

describe("grounding quotes recorded with padding", () => {
  it("still matches the passage the quote came from", () => {
    expect(evidenceFound(["  the pool pays monthly  "], "terms: the pool pays monthly for accepted work")).toBe(true);
    expect(evidenceFound(["the pool pays monthly"], "terms: the pool pays monthly for accepted work")).toBe(true);
    expect(evidenceFound(["  the pool pays weekly  "], "terms: the pool pays monthly for accepted work")).toBe(false);
  });
  it("still matches a padded rule quote only in its own source", () => {
    const policy = [{ path: "RULES.md", text: "Only merged work counts toward the pool." }];
    expect(ruleQuoted({ source: "RULES.md", quote: "  Only merged work counts  " }, policy)).toBe(true);
    expect(ruleQuoted({ source: "OTHER.md", quote: "  Only merged work counts  " }, policy)).toBe(false);
  });
});
