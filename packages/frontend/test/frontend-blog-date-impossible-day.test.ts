// spec/frontend/blog.md, "Story: Read the blog"
import { describe, expect, it } from "vitest";
import { formatPostDate, formatPostMoment } from "../src/screens/blog/BlogBody.tsx";
describe("blog date impossible day", () => {
  it("a date on an impossible day reads as no date", () => {
    expect(formatPostDate("2026-02-30T00:00:00.000Z")).toBe("");
    expect(formatPostDate("2025-02-29")).toBe("");
    expect(formatPostMoment("2026-04-31T12:00:00.000Z")).toBe("");
  });
  it("a real date still reads", () => {
    expect(formatPostDate("2024-02-29T00:00:00.000Z")).toBe("29 February 2024");
    expect(formatPostDate(null)).toBe("");
  });
});
