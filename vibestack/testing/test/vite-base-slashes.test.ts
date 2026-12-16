import { describe, expect, it } from "vitest";
import { normalizeBasePrefix } from "../../vite.ts";

describe("normalizeBasePrefix", () => {
  it("a Vite base of slashes alone is no base prefix", () => {
    expect(normalizeBasePrefix("//")).toBe("");
    expect(normalizeBasePrefix("/app//")).toBe("/app");
    expect(normalizeBasePrefix("/app/")).toBe("/app");
    expect(normalizeBasePrefix("./")).toBe("");
  });
});
