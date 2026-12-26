// spec/frontend/blog.md, "A blog address names the index, a post, the manage list or the editor, and nothing else"
import { describe, expect, it } from "vitest";
import { blogTargetKey } from "../src/screens/blog/target.ts";

describe("blog target key", () => {
  it("keeps a post slug containing a slash distinct from the editor it would spell", () => {
    // /blog/manage%2Fabc decodes to the single segment "manage/abc", a post;
    // /blog/manage/abc is the editor of post "abc". Their runtime keys differ.
    expect(blogTargetKey({ view: "BlogPost", slug: "manage/abc" })).toBe("/blog/manage%2Fabc");
    expect(blogTargetKey({ view: "BlogEditor", id: "abc" })).toBe("/blog/manage/abc");
    expect(blogTargetKey({ view: "BlogPost", slug: "manage/new" })).not.toBe(blogTargetKey({ view: "BlogEditor", id: undefined }));
  });

  it("leaves ordinary slugs and editor ids unchanged", () => {
    expect(blogTargetKey({ view: "BlogIndex" })).toBe("/blog");
    expect(blogTargetKey({ view: "BlogManage" })).toBe("/blog/manage");
    expect(blogTargetKey({ view: "BlogPost", slug: "how-slop-works" })).toBe("/blog/how-slop-works");
    expect(blogTargetKey({ view: "BlogEditor", id: "0123456789abcdef0123456789abcdef" })).toBe("/blog/manage/0123456789abcdef0123456789abcdef");
    expect(blogTargetKey({ view: "BlogEditor", id: undefined })).toBe("/blog/manage/new");
  });
});
