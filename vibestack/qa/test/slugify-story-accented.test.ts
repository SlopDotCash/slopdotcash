import { describe, expect, it } from "vitest";
import { slugifyStory } from "../index.ts";

describe("slugifyStory", () => {
  it("keeps the letters of an accented title", () => {
    expect(slugifyStory("spec/café.md", "Story: Café déjà vu")).toBe("cafe--cafe-deja-vu");
    expect(slugifyStory("spec/café.md", "Story: Café")).not.toBe(slugifyStory("spec/caf.md", "Story: Caf"));
  });

  it("keeps letters that do not decompose into a base plus mark", () => {
    expect(slugifyStory("spec/soren.md", "Story: Søren")).toBe("soren--soren");
    expect(slugifyStory("spec/strasse.md", "Story: Straße")).toBe("strasse--strasse");
    expect(slugifyStory("spec/aesop.md", "Story: Æsop in Łódź")).toBe("aesop--aesop-in-lodz");
  });

  it("slugs a plain ASCII title as before", () => {
    expect(slugifyStory("spec/hello.md", "Story: Say hello")).toBe("hello--say-hello");
  });
});
