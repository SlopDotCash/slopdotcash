// spec/backend/projectRegistry.md, "Each permanent repository id and each path key belongs to at most one project"
import { describe, expect, it } from "vitest";
import { githubUserIdFromPack, legacyUserId } from "../src/projects/nodeId.ts";

describe("github user id byte readers", () => {
  it("reads a packed and a legacy id", () => {
    expect(githubUserIdFromPack([146, 0, 206, 0, 0, 0, 42])).toBe(42n);
    expect(legacyUserId([48, 52, 58, 85, 115, 101, 114, 52, 50])).toBe(42n);
  });

  it("refuses a byte that is not a byte instead of throwing", () => {
    expect(githubUserIdFromPack([146, 0, 206, 1.5, 2, 3, 4])).toBe(0n);
    expect(githubUserIdFromPack([146, 0, 206, Number.NaN, 2, 3, 4])).toBe(0n);
    expect(legacyUserId([48, 52, 58, 85, 115, 101, 114, 52.5])).toBe(0n);
    expect(legacyUserId([48, 52, 58, 85, 115, 101, 114, Number.NaN])).toBe(0n);
  });
});
