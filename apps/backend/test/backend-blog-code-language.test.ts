// spec/backend/blog.md, "A post is published only with a title, a summary and a body, and stays complete while it is live"
import { describe, expect, it } from "vitest";
import { languagePattern } from "../src/blog/body.ts";

describe("blog code block language", () => {
  it("refuses a language that is only or ends in a separator", () => {
    expect(languagePattern.test("-")).toBe(false);
    expect(languagePattern.test("c-")).toBe(false);
    expect(languagePattern.test("-c")).toBe(false);
    expect(languagePattern.test("c--")).toBe(false);
  });

  it("still accepts ordinary languages and no language", () => {
    expect(languagePattern.test("")).toBe(true);
    expect(languagePattern.test("typescript")).toBe(true);
    expect(languagePattern.test("c")).toBe(true);
    expect(languagePattern.test("c++")).toBe(true);
    expect(languagePattern.test("c#")).toBe(true);
    expect(languagePattern.test("objective-c")).toBe(true);
    expect(languagePattern.test("a".repeat(24))).toBe(true);
    expect(languagePattern.test("a".repeat(25))).toBe(false);
  });
});
