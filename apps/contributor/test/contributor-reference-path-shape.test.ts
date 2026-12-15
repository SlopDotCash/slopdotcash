// spec/contributor/publication.md, "The server renders only template files whose bytes match the index digest"
import { describe, expect, it } from "vitest";
import { isReferencePath } from "../src/render/publication.ts";

describe("reference path shape", () => {
  it("a reference path names a slug, not hyphens", () => {
    expect(isReferencePath("references/-.md")).toBe(false);
    expect(isReferencePath("references/-guide.md")).toBe(false);
    expect(isReferencePath("references/guide-.md")).toBe(false);
  });
  it("a real reference slug still names one", () => {
    expect(isReferencePath("references/guide.md")).toBe(true);
    expect(isReferencePath("references/getting-started.md")).toBe(true);
    expect(isReferencePath("references/Guide.md")).toBe(false);
  });
});
