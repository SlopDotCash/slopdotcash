import { describe, expect, it } from "vitest";
import { slugifyStory } from "../stories.ts";

describe("slugifyStory", () => {
  it("keeps non-Latin letters of a story title in the slug", () => {
    expect(slugifyStory("spec/auth.md", "Story: ログイン 成功")).toBe("auth--ログイン-成功");
    expect(slugifyStory("spec/auth.md", "Story: Café déjà vu")).toBe("auth--café-déjà-vu");
  });
  it("still slugs an ASCII title as before", () => {
    expect(slugifyStory("spec/auth.md", "Story: Sign in, again!")).toBe("auth--sign-in-again");
  });
});
