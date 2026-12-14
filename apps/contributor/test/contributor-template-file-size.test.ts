// spec/contributor/publication.md, "The template index binds templateSha256 to the template, renderer and accepted-revision digests"
import { describe, expect, it } from "vitest";
import { maxTemplateFileBytes, templateGroup } from "../src/render/templateIndex.ts";

describe("template group", () => {
  it("refuses a file past the template file bound", () => {
    expect(templateGroup("contributor", [{ path: "SKILL.md", bytes: new Uint8Array(maxTemplateFileBytes + 1) }])).toEqual({ kind: "unboundedTree" });
    expect(templateGroup("contributor", [{ path: "SKILL.md", bytes: new Uint8Array(maxTemplateFileBytes) }]).kind).toBe("group");
  });
});
