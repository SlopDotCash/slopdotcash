// spec/contributor/publication.md, "The template index binds templateSha256 to the template, renderer and accepted-revision digests"
import { describe, expect, it } from "vitest";
import { templateGroup } from "../src/render/templateIndex.ts";

const bytes = (text: string) => new TextEncoder().encode(text);

describe("templateIndex path control characters", () => {
  it.each([
    "references/a\u0001b.md",
    "references/a\tb.md",
    "references/a\nb.md",
    "references/a\u007fb.md",
  ])("refuses a template path carrying a control character: %j", (badPath) => {
    const files = [
      { path: "SKILL.md", bytes: bytes("skill") },
      { path: badPath, bytes: bytes("bad") },
    ];
    expect(templateGroup("contributor", files)).toEqual({ kind: "unboundedTree" });
  });

  it("keeps accepting a plain relative template path", () => {
    const files = [
      { path: "SKILL.md", bytes: bytes("skill") },
      { path: "references/guide.md", bytes: bytes("guide") },
    ];
    expect(templateGroup("contributor", files).kind).toBe("group");
  });
});
