// spec/frontend/blog.md, "A blog address names the index, a post, the manage list or the editor, and nothing else"
import { describe, expect, it } from "vitest";
import { blogTargetKey } from "../src/screens/blog/target.ts";

describe("blog target key", () => {
  it("names ordinary targets as before", () => {
    expect(blogTargetKey({ view: "BlogPost", slug: "hello-world" })).toBe("/blog/hello-world");
    expect(blogTargetKey({ view: "BlogEditor", id: undefined })).toBe("/blog/manage/new");
    expect(blogTargetKey({ view: "BlogManage" })).toBe("/blog/manage");
  });

  it("keeps a slug or id in one path segment", () => {
    expect(blogTargetKey({ view: "BlogPost", slug: "manage/new" })).toBe("/blog/manage%2Fnew");
    expect(blogTargetKey({ view: "BlogPost", slug: "manage/new" })).not.toBe(blogTargetKey({ view: "BlogEditor", id: undefined }));
    expect(blogTargetKey({ view: "BlogPost", slug: "a b?x#y" })).toBe("/blog/a%20b%3Fx%23y");
    expect(blogTargetKey({ view: "BlogEditor", id: "../manage" })).toBe("/blog/manage/..%2Fmanage");
  });
});
