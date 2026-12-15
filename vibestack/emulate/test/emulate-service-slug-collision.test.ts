import { describe, expect, it } from "vitest";
import { sanitizeServiceSlug } from "../runtime.ts";

describe("sanitizeServiceSlug", () => {
  it("gives services that slugify alike different pid-file names", () => {
    expect(sanitizeServiceSlug("Foo Bar")).not.toBe(sanitizeServiceSlug("foo-bar"));
    expect(sanitizeServiceSlug("foo bar")).not.toBe(sanitizeServiceSlug("foo/bar"));
    expect(sanitizeServiceSlug("foo-bar")).toBe("foo-bar");
  });
});
