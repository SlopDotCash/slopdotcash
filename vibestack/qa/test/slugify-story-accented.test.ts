import { describe, expect, it } from "vitest";
import { slugifyStory } from "../index.ts";

describe("slugifyStory", () => {
  it("keeps the letters of an accented title", () => {
    expect(slugifyStory("spec/café.md", "Story: Café déjà vu")).toBe("cafe--cafe-deja-vu");
    expect(slugifyStory("spec/café.md", "Story: Café")).not.toBe(slugifyStory("spec/caf.md", "Story: Caf"));
  });

  it("slugs a plain ASCII title as before", () => {
    expect(slugifyStory("spec/hello.md", "Story: Say hello")).toBe("hello--say-hello");
  });
});
