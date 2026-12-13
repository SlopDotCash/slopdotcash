// spec/backend/wantedItems.md, "Only a current owner adds an item, to a repository the project lists, with a title and a description"
import { describe, expect, it } from "vitest";
import { fieldsProblem } from "../src/blog/body.ts";
import { characterCount } from "../src/projects/wantedItems/text.ts";

describe("wanted item text characters", () => {
  it("counts characters, not UTF-16 units", () => {
    expect(characterCount("🚀".repeat(61))).toBe(61);
    expect(characterCount("🚀".repeat(4))).toBe(4);
    expect(characterCount("🚀".repeat(2001))).toBe(2001);
    expect(characterCount("Document the CLI flags")).toBe(22);
  });
});

describe('blog fields NUL text (spec/backend/blog.md, "A post is published only with a title, a summary and a body, and stays complete while it is live")', () => {
  it("refuses a title holding a real NUL and accepts the caret-at spelling as ordinary text", () => {
    const fields = {
      slug: "how-slop-works",
      title: "How Slop works",
      summary: "A summary",
      authorName: "Ada",
      body: [{ kind: "paragraph" as const, text: "Body text" }],
      coverMediaId: null,
    };
    expect(fieldsProblem(fields)).toBeUndefined();
    expect(fieldsProblem({ ...fields, title: "How\0Slop works" })).toBeDefined();
    expect(fieldsProblem({ ...fields, title: "How ^@ Slop works" })).toBeUndefined();
  });
});
