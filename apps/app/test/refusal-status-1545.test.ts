// spec/frontend/blog.md, "Story: Read the blog"
import { describe, expect, it } from "vitest";
import { refusal } from "../src/worker/html.ts";

describe("worker refusal response", () => {
  it("keeps a usable status and its headers", () => {
    const response = refusal(403, { "x-reason": "no" });
    expect(response.status).toBe(403);
    expect(response.headers.get("cache-control")).toBe("no-store");
    expect(response.headers.get("x-reason")).toBe("no");
  });

  it("serves a 500 instead of throwing on a status Response cannot carry", () => {
    expect(refusal(0).status).toBe(500);
    expect(refusal(999).status).toBe(500);
    expect(refusal(200.5).status).toBe(500);
    expect(refusal(Number.NaN).status).toBe(500);
  });
});
