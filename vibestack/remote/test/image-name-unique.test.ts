import { describe, expect, it } from "vitest";
import { imageName } from "../image.ts";

describe("imageName uniqueness", () => {
  it("keeps long repository keys that share a prefix, and saves within one second, apart", () => {
    const now = Date.parse("2026-12-14T00:00:00.000Z");
    const alpha = "some-org-some-very-long-repository-name-for-the-service-alpha-abc123";
    const beta = "some-org-some-very-long-repository-name-for-the-service-beta-def456";
    expect(imageName(alpha, now)).not.toBe(imageName(beta, now));
    expect(imageName(alpha, now)).not.toBe(imageName(alpha, now + 500));
    for (const name of [imageName(alpha, now), imageName("r", now)]) {
      expect(name).toMatch(/^vs-[a-z0-9-]+$/);
      expect(name.length).toBeLessThanOrEqual(60);
    }
  });
});
