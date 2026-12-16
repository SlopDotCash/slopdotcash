// spec/frontend/blog.md, "Story: Publish and edit posts"
import { describe, expect, it } from "vitest";
import { localInputOf } from "../src/screens/blog/BlogManage.tsx";
describe("blog local input unreadable", () => {
  it("an unreadable scheduled time reads as no local input, not a throw", () => {
    expect(localInputOf("soon")).toBe("");
    expect(localInputOf("")).toBe("");
  });
  it("a readable scheduled time still reads as a local input", () => {
    expect(localInputOf("2026-12-20T10:30:00.000Z")).toMatch(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/u);
  });
});
