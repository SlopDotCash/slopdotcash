import { describe, expect, it } from "vitest";
import { postingJson } from "../src/blog/feed.ts";

const postWith = (text: string) => ({
  id: "post-1",
  slug: "bold-asterisk",
  title: "Bold asterisk",
  summary: "Summary",
  authorName: "Slop",
  body: [{ kind: "paragraph" as const, text }],
  status: "published" as const,
  everPublished: true,
  revision: 1,
  publishedAt: "2026-12-25T00:00:00.000Z",
  updatedAt: "2026-12-25T00:00:00.000Z",
  cover: null,
  video: null,
});
const articleBody = (text: string): string =>
  (JSON.parse(postingJson(postWith(text))) as { articleBody: string }).articleBody;

describe("blog plain text inline marks", () => {
  it("strips bold marks around text containing a single asterisk", () => {
    expect(articleBody("Total **2 * 3** units.")).toBe("Total 2 * 3 units.");
    expect(articleBody("**a *b* c**")).toBe("a *b* c");
  });

  it("keeps ordinary bold, italic and adjacent bold spans unchanged", () => {
    expect(articleBody("**plain** and *soft*")).toBe("plain and soft");
    expect(articleBody("**a**b**c**")).toBe("abc");
  });
});
