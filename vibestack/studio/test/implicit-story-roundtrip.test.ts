import { describe, expect, it } from "vitest";
import { outlineOf, textOf } from "../src/markdown.ts";

describe("studio markdown roundtrip", () => {
  it("does not invent a heading for rules before the first story", () => {
    const implicit = "### A rule\nBody\n";
    expect(textOf(outlineOf("spec/x.md", implicit))).toBe(implicit);
    const explicit = "## \n### A rule\nBody\n";
    expect(textOf(outlineOf("spec/x.md", explicit))).toBe(explicit);
    const normal = "## Story\n\n### A rule\nBody\n";
    expect(textOf(outlineOf("spec/x.md", normal))).toBe(normal);
  });
});
