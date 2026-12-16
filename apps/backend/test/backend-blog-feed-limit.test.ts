import { describe, expect, test } from "vitest";
import { feedXml } from "../src/blog/feed.ts";

const post = {
  slug: "hello",
  title: "Hello",
  summary: "A post",
  authorName: "Slop",
  publishedAt: "2026-12-01T00:00:00.000Z",
  updatedAt: "2026-12-01T00:00:00.000Z",
  cover: null,
  video: null,
};

describe("blog feed limit", () => {
  test("a negative limit lists no posts instead of all but the last", () => {
    expect(feedXml([post], -1)).not.toContain("<item>");
    expect(feedXml([post], 1)).toContain("<item>");
  });
});
