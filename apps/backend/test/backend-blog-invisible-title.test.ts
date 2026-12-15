// spec/backend/blog.md, "A post is published only with a title, a summary and a body, and stays complete while it is live"
import { describe, expect, it } from "vitest";
import { titled } from "../src/blog/body.ts";

describe("blog titled text", () => {
  it("a title or summary of only invisible characters is not titled", () => {
    expect(titled({ title: "\u200b\ufe0f", summary: "A real summary" })).toBe(false);
    expect(titled({ title: "A real title", summary: "\u2800\u3164" })).toBe(false);
    expect(titled({ title: "A real title", summary: "A real summary" })).toBe(true);
  });
});
