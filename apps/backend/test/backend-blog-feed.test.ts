// spec/backend/blog.md, "Story: Read the blog"
import { describe, expect, it } from "vitest";
import { feedXml } from "../src/blog/feed.ts";

// One decoding pass, as an XML parser or an HTML renderer performs it:
// entities produced by decoding are not decoded again in the same pass.
function decodedOnce(text: string): string {
  const named: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", copy: "©" };
  return text.replace(/&(#\d+|[a-z]+);/gu, (entity, name: string) =>
    name.startsWith("#") ? String.fromCodePoint(Number(name.slice(1))) : (named[name] ?? entity),
  );
}

describe("blog feed", () => {
  it("keeps a literal entity spelling in a summary rendered as HTML from the RSS description", () => {
    const summary = 'Write &copy; in HTML for Fish & Chips <guide> "quoted"';
    const xml = feedXml(
      [
        {
          slug: "html-entities",
          title: "Fish & Chips <guide>",
          summary,
          authorName: "Slop",
          publishedAt: "2026-12-01T00:00:00.000Z",
          updatedAt: "2026-12-01T00:00:00.000Z",
          cover: null,
          video: null,
        },
      ],
      10,
    );
    expect(xml).toContain("<title>Fish &amp; Chips &lt;guide&gt;</title>");
    // RSS readers may render the item description as HTML after XML parsing,
    // so the description carries HTML-escaped text inside the XML escaping:
    // decoding both layers, in order, yields the plain summary verbatim,
    // including the literal "&copy;" spelling rather than the © character.
    const descriptions = [...xml.matchAll(/<description>([^<]*)<\/description>/gu)].map((match) => match[1] ?? "");
    const itemDescription = descriptions.at(-1) ?? "";
    expect(decodedOnce(decodedOnce(itemDescription))).toBe(summary);
  });
});
