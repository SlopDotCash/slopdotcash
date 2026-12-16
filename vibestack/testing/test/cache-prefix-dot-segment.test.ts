import { describe, expect, it } from "vitest";
import { resolvePrefix } from "../../remote-cache.ts";

describe("resolvePrefix", () => {
  it("a dot or empty segment in the cache prefix names no directory", () => {
    expect(resolvePrefix("a/./b")).toBe("a/b/");
    expect(resolvePrefix("a//b")).toBe("a/b/");
    expect(resolvePrefix("cache")).toBe("cache/");
    expect(() => resolvePrefix(".")).toThrow();
  });
});
