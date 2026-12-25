import { describe, expect, it } from "vitest";
import { validSlug } from "../src/blog/body.ts";

describe("post slug spelling reading", () => {
  it("reads a padded or capitalised slug as that slug", () => {
    expect(validSlug("hello-world")).toBe(true);
    expect(validSlug(" Hello-World ")).toBe(true);
    expect(validSlug("HELLO-WORLD")).toBe(true);
    expect(validSlug(" hello world ")).toBe(false);
    expect(validSlug("")).toBe(false);
  });
});
