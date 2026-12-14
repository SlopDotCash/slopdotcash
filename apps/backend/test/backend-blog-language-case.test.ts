// spec/backend/blog.md, "A post is published only with a title, a summary and a body, and stays complete while it is live"
import { describe, expect, it } from "vitest";
import { fieldsProblem } from "../src/blog/body.ts";

const fields = (language: string) => ({
  slug: "hello-world", title: "Hello", summary: "Summary", authorName: "Ada",
  body: [{ kind: "code" as const, text: "const x = 1;", language }],
  coverMediaId: null,
});

describe("backend blog code language", () => {
  it("a code language spelled in its usual case is a language", () => {
    for (const language of ["TypeScript", "C#", "F#", "Rust"]) {
      expect(fieldsProblem(fields(language))).toBeUndefined();
    }
    expect(fieldsProblem(fields("not a language!"))).toBeDefined();
  });
});
