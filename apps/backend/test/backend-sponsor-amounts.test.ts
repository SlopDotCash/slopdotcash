// spec/backend/sponsorProgrammes.md, "A programme binds its sponsor, project, months, fee rate, rules digest, and signed terms"
import { describe, expect, it } from "vitest";
import { feedXml } from "../src/blog/feed.ts";
import { addMinor, availableMinor, parsePositiveMinor, statusFromMinor } from "../src/sponsors/amounts.ts";

describe("sponsor programme amount accumulation", () => {
  it("keeps the available balance readable after accepted deposits accumulate past 39 digits", () => {
    const maxDeposit = parsePositiveMinor(((1n << 128n) - 1n).toString());
    expect(maxDeposit).toBeDefined();
    let deposited = "0";
    for (let i = 0; i < 3; i += 1) deposited = addMinor(deposited, maxDeposit as bigint);
    expect(deposited).toBe((((1n << 128n) - 1n) * 3n).toString());
    expect(availableMinor(deposited, "0", "0", "0")).toBe(((1n << 128n) - 1n) * 3n);
    expect(addMinor(deposited, 1n)).toBe((((1n << 128n) - 1n) * 3n + 1n).toString());
    expect(statusFromMinor("0", "0", "0", availableMinor(deposited, "0", "0", "0"))).toBe("active");
  });
});

describe("feedXml limit", () => {
  it("serves no posts for a negative limit instead of dropping only the last one", () => {
    const post = (slug: string) => ({
      slug, title: slug, summary: "s", authorName: "Slop",
      publishedAt: "2026-12-01T00:00:00.000Z", updatedAt: "2026-12-01T00:00:00.000Z", cover: null, video: null,
    });
    const posts = [post("one"), post("two"), post("three")];
    expect(feedXml(posts, -1)).not.toContain("<title>one</title>");
    expect(feedXml(posts, 0)).not.toContain("<title>one</title>");
    expect(feedXml(posts, 1.5)).toContain("<title>one</title>");
    expect(feedXml(posts, 1.5)).not.toContain("<title>two</title>");
    expect(feedXml(posts, 2)).toContain("<title>two</title>");
  });
});
