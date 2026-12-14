// spec/frontend/blog.md, "Story: Read the blog"
import { describe, expect, it } from "vitest";
import { refusal } from "../src/worker/html.ts";

describe("refusal status", () => {
  it("keeps a valid refusal status", () => {
    expect(refusal(404).status).toBe(404);
    expect(refusal(503).status).toBe(503);
  });

  it("answers 500 instead of throwing on an unmeasurable status", () => {
    expect(refusal(Number.NaN).status).toBe(500);
    expect(refusal(99).status).toBe(500);
    expect(refusal(600).status).toBe(500);
    expect(refusal(404.5).status).toBe(500);
  });
});
