// spec/frontend/blog.md, "A blog address names the index, a post, the manage list or the editor, and nothing else"
import { describe, expect, it } from "vitest";
import { blogTargetKey } from "../src/screens/blog/target.ts";

describe("blog target key", () => {
  it("does not let a post slug with a slash share the editor key", () => {
    expect(blogTargetKey({ view: "BlogPost", slug: "manage/42" })).not.toBe(blogTargetKey({ view: "BlogEditor", id: "42" }));
    expect(blogTargetKey({ view: "BlogPost", slug: "a?b#c" })).toBe("/blog/a%3Fb%23c");
  });

  it("keeps ordinary keys unchanged", () => {
    expect(blogTargetKey({ view: "BlogIndex" })).toBe("/blog");
    expect(blogTargetKey({ view: "BlogManage" })).toBe("/blog/manage");
    expect(blogTargetKey({ view: "BlogPost", slug: "hello-world" })).toBe("/blog/hello-world");
    expect(blogTargetKey({ view: "BlogEditor", id: undefined })).toBe("/blog/manage/new");
  });
});
