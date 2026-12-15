import { describe, expect, it } from "vitest";
import { imageName } from "../image.ts";

describe("imageName", () => {
  it("keeps two long repository keys apart within the length limit", () => {
    const prefix = "a".repeat(80);
    const one = imageName(`${prefix}-one`, 1_700_000_000_000);
    const two = imageName(`${prefix}-two`, 1_700_000_000_000);
    expect(one).not.toBe(two);
    expect(one.length).toBeLessThanOrEqual(60);
    expect(one).toMatch(/^[a-z0-9-]+$/);
  });
  it("still names a short key with its stamp", () => {
    expect(imageName("repo", 1_700_000_000_000)).toMatch(/^vs-repo-[0-9a-f]{8}-[a-z0-9]+$/);
  });
});
