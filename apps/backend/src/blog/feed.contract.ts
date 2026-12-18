// spec/frontend/blog.md, "Story: Read the blog"
import { Arbitrary } from "effect";
import { contract } from "vibestack/testing";
import { feedXml } from "./feed.ts";

const post = {
  slug: "fish-and-chips",
  title: "Fish & Chips",
  summary: "Fish & Chips <3",
  authorName: "Slop",
  publishedAt: "2026-12-10T04:28:00.000Z",
  updatedAt: "2026-12-10T04:28:00.000Z",
  cover: null,
  video: null,
};

export const aFeedSummaryIsEscapedOnce = contract({
  input: Arbitrary.Constant([post]),
  run: (posts) => feedXml(posts, 50),
  invariant: (_posts, xml) =>
    xml.includes("<description>Fish &amp; Chips &lt;3</description>") && !xml.includes("&amp;amp;") && !xml.includes("&amp;lt;"),
});
