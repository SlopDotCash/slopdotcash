import { describe, expect, it } from "vitest";
import { slugifyStory } from "../stories.ts";

describe("slugifyStory", () => {
  it("gives a story whose title has no ASCII slug characters a distinct stable slug", () => {
    const login = slugifyStory("spec/foo.md", "Story: ログイン");
    const register = slugifyStory("spec/foo.md", "Story: 登録");
    expect(login).toMatch(/^foo--[0-9a-f]{8}$/);
    expect(register).toMatch(/^foo--[0-9a-f]{8}$/);
    expect(login).not.toBe(register);
    expect(slugifyStory("spec/foo.md", "Story: ログイン")).toBe(login);
  });

  it("keeps ASCII titles as they were", () => {
    expect(slugifyStory("spec/foo.md", "Story: Say hello")).toBe("foo--say-hello");
  });
});
