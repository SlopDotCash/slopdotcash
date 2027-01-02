// spec/contributor/publication.md, "The template index binds templateSha256 to the template, renderer and accepted-revision digests"
import { describe, expect, it } from "vitest";
import { templateGroup } from "../src/render/templateIndex.ts";

const bytes = (text: string) => new TextEncoder().encode(text);

describe("templateIndex path byte lengths", () => {
  it("refuses a path segment over 255 UTF-8 bytes and a path over 1024 UTF-8 bytes", () => {
    const longSegment = "references/" + "\u00e9".repeat(128) + ".md";
    const longPath = ["a", "b", "c", "d", "e", "f"].map((letter) => letter.repeat(200)).join("/") + ".md";
    for (const badPath of [longSegment, longPath]) {
      const files = [
        { path: "SKILL.md", bytes: bytes("skill") },
        { path: badPath, bytes: bytes("bad") },
      ];
      expect(templateGroup("contributor", files)).toEqual({ kind: "unboundedTree" });
    }
  });

  it("keeps accepting a path inside both byte limits", () => {
    const files = [
      { path: "SKILL.md", bytes: bytes("skill") },
      { path: "references/" + "a".repeat(240) + ".md", bytes: bytes("guide") },
    ];
    expect(templateGroup("contributor", files).kind).toBe("group");
  });
});
