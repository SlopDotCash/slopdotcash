import { describe, expect, it } from "vitest";
import { isDigest, isProjectId } from "../src/render/fields.ts";

describe("project id and digest spelling reading", () => {
  it("reads a padded or capitalised id/digest as itself", () => {
    expect(isProjectId("my-project")).toBe(true);
    expect(isProjectId(" My-Project ")).toBe(true);
    expect(isProjectId("MY-PROJECT")).toBe(true);
    expect(isProjectId("-bad-")).toBe(false);
    expect(isProjectId("")).toBe(false);
    expect(isDigest("a".repeat(64))).toBe(true);
    expect(isDigest(" " + "AB".repeat(32) + " ")).toBe(true);
    expect(isDigest("g".repeat(64))).toBe(false);
    expect(isDigest("a".repeat(63))).toBe(false);
  });
});
