// spec/frontend/blog.md, "A blog address names the index, a post, the manage list or the editor, and nothing else"
import { describe, expect, it } from "vitest";
import { blogTargetKey, blogTargetOf } from "../src/screens/blog/target.ts";

describe("blog address recorded with padded or blank segments", () => {
  it("still names its page", () => {
    expect(blogTargetOf([" blog ", " my-post "])).toEqual({ view: "BlogPost", slug: "my-post" });
    expect(blogTargetOf(["blog", "manage", " New "])).toEqual({ view: "BlogEditor", id: undefined });
  });

  it("keys a padded slug or id plainly", () => {
    expect(blogTargetKey({ view: "BlogPost", slug: " my-post " })).toBe("/blog/my-post");
    expect(blogTargetKey({ view: "BlogPost", slug: "  " })).toBe("/blog");
    expect(blogTargetKey({ view: "BlogEditor", id: "  " })).toBe("/blog/manage/new");
  });
});
