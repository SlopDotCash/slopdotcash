// spec/backend/blog.md, "A video post shares its video, and any other post shares its title"
import { describe, expect, it } from "vitest";
import { postingJson } from "../src/blog/feed.ts";

function authorOf(authorName: string): unknown {
  const post = {
    id: "1", slug: "hello", title: "Hello", summary: "Summary", authorName,
    body: [{ kind: "paragraph" as const, text: "Hi" }], status: "published" as const, everPublished: true, revision: 1,
    publishedAt: "2026-12-01T00:00:00.000Z", updatedAt: "2026-12-01T00:00:00.000Z", cover: null, video: null,
  };
  return (JSON.parse(postingJson(post)) as { readonly author: unknown }).author;
}

describe("postingJson author", () => {
  it("reads the house author in any case as the organization", () => {
    for (const name of ["Slop", "slop", "SLOP", " slop "]) {
      expect(authorOf(name), name).toEqual({ "@type": "Organization", name: "Slop", url: "https://slop.cash" });
    }
  });

  it("keeps another author a person under their own name", () => {
    expect(authorOf("Slop Team")).toEqual({ "@type": "Person", name: "Slop Team", url: "https://slop.cash/blog" });
    expect(authorOf("sloppy")).toEqual({ "@type": "Person", name: "sloppy", url: "https://slop.cash/blog" });
  });
});
