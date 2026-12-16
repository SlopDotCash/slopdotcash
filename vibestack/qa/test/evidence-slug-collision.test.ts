import { describe, expect, it } from "vitest";
import { sanitizeSlug } from "../evidence.ts";

describe("sanitizeSlug", () => {
  it("two story slugs that sanitize alike do not share an evidence directory", () => {
    expect(sanitizeSlug("a/b")).not.toBe(sanitizeSlug("a-b"));
    expect(sanitizeSlug("a-b")).toBe("a-b");
    expect(sanitizeSlug("")).not.toBe(sanitizeSlug("story"));
    expect(sanitizeSlug("")).toMatch(/^story-[0-9a-f]{8}$/);
  });
});
