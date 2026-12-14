// spec/backend/blog.md, "A scheduled post is public only from its live time, and a post keeps the time it first went live"
import { describe, expect, it } from "vitest";
import { lastChanged } from "../src/blog/feed.ts";

describe("blog last changed", () => {
  it("compares instants, not stamp spellings", () => {
    expect(lastChanged({ publishedAt: "2026-01-01T01:00:00+02:00", updatedAt: "2026-01-01T00:30:00.000Z" })).toBe("2026-01-01T00:30:00.000Z");
    expect(lastChanged({ publishedAt: "2026-01-01T00:30:00.000Z", updatedAt: "2026-01-01T01:00:00+02:00" })).toBe("2026-01-01T00:30:00.000Z");
    expect(lastChanged({ publishedAt: "2026-01-02T00:00:00.000Z", updatedAt: "2026-01-01T00:00:00.000Z" })).toBe("2026-01-02T00:00:00.000Z");
    expect(lastChanged({ publishedAt: null, updatedAt: "2026-01-01T00:00:00.000Z" })).toBe("2026-01-01T00:00:00.000Z");
  });
});
