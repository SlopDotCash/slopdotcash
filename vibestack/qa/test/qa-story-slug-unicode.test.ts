import { describe, expect, it } from "vitest";
import { slugifyStory } from "../stories.ts";

describe("slugifyStory", () => {
  it("keeps non-Latin letters of a story title in the slug", () => {
    expect(slugifyStory("spec/auth.md", "Story: ログイン 成功")).toBe("auth--ログイン-成功");
    expect(slugifyStory("spec/auth.md", "Story: Café déjà vu")).toBe("auth--café-déjà-vu");
  });
  it("slugs a decomposed title as its precomposed spelling", () => {
    expect(slugifyStory("spec/auth.md", "Story: Cafe\u0301 de\u0301ja\u0300 vu")).toBe("auth--caf\u00e9-d\u00e9j\u00e0-vu");
    expect(slugifyStory("spec/auth.md", "Story: \u0130stanbul")).toBe("auth--i\u0307stanbul");
  });
  it("still slugs an ASCII title as before", () => {
    expect(slugifyStory("spec/auth.md", "Story: Sign in, again!")).toBe("auth--sign-in-again");
  });
});
